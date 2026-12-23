import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import {
  type AllowedAttachmentMimeType,
  type FileSecurityValidatorPort,
  InvalidFileContentError,
  MaliciousFileDetectedError,
  UnsupportedFileTypeError,
  type ValidateAndSanitizeFileInput,
  type ValidatedFileArtifact,
} from '../../application/ports/file-security-validator.port.js';
import { ObjectStorageSizeExceededError } from '../../application/ports/object-storage.port.js';

const MAX_IMAGE_DIMENSION = 10_000;
const AVATAR_MAX_PIXELS = 25_000_000;
const ATTACHMENT_MAX_PIXELS = 40_000_000;
const PDF_MAX_STREAMS_TO_INSPECT = 200;
const PDF_MAX_TOTAL_INFLATED_BYTES = 20 * 1024 * 1024;
const PDF_MAX_SINGLE_INFLATE_BYTES = 5 * 1024 * 1024;

/**
 * Tokens de diccionario PDF que permiten ejecución de código, lanzamiento de programas,
 * envío silencioso de datos, formularios XFA activos o archivos incrustados.
 */
const FORBIDDEN_PDF_TOKEN_REGEX =
  /\/(?:JavaScript|JS|Launch|SubmitForm|ImportData|RichMedia|XFA|EmbeddedFile|EmbeddedFiles|OpenAction|AA|GoToE|GoToR|Sound|Movie|Rendition)(?=[\s/<>[\]()\r\n]|$)/i;

const DANGEROUS_TEXT_PREFIX_REGEX = /^\s*(?:<\?xml|<svg|<!doctype\s+html|<html|<script|#!\/)/i;

type DetectedFormat =
  | { kind: 'IMAGE'; mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' }
  | { kind: 'PDF'; mime: 'application/pdf'; ext: 'pdf' };

function detectFormatByMagicBytes(buffer: Buffer): DetectedFormat | null {
  if (buffer.byteLength < 12) {
    return null;
  }

  // Rechazo explícito de ejecutables (PE/MZ, ELF, Mach-O) y contenedores ZIP/JAR/DOCX
  if (
    (buffer[0] === 0x4d && buffer[1] === 0x5a) || // MZ (EXE/DLL)
    (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) || // ELF
    (buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) // ZIP/JAR/DOCX
  ) {
    throw new MaliciousFileDetectedError(
      'El archivo parece ser un ejecutable o archivo comprimido no permitido.',
    );
  }

  const headText = buffer.subarray(0, Math.min(256, buffer.byteLength)).toString('utf8');
  if (DANGEROUS_TEXT_PREFIX_REGEX.test(headText)) {
    throw new MaliciousFileDetectedError(
      'No se permiten archivos SVG, XML, HTML ni scripts por riesgo de ejecución de código.',
    );
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'IMAGE', mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { kind: 'IMAGE', mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { kind: 'IMAGE', mime: 'image/webp', ext: 'webp' };
  }

  // PDF: %PDF-1.x o %PDF-2.x
  const pdfHead = buffer.subarray(0, 8).toString('ascii');
  if (/^%PDF-[12]\.\d/.test(pdfHead)) {
    return { kind: 'PDF', mime: 'application/pdf', ext: 'pdf' };
  }

  return null;
}

/**
 * Decodifica escapes hexadecimales en nombres PDF (p. ej. `/J#61vaScript` -> `/JavaScript`)
 * para impedir evasión por ofuscación de nombres.
 */
function decodePdfHexNames(rawLatin1: string): string {
  return rawLatin1.replace(/#([0-9a-fA-F]{2})/g, (_match, hex: string) => {
    const code = Number.parseInt(hex, 16);
    // Solo decodifica ASCII imprimible; preserva lo demás.
    return code >= 0x20 && code <= 0x7e ? String.fromCharCode(code) : _match;
  });
}

function inspectPdfBuffer(buffer: Buffer): void {
  const tailWindow = buffer.subarray(Math.max(0, buffer.byteLength - 4096)).toString('latin1');

  if (!tailWindow.includes('%%EOF')) {
    throw new InvalidFileContentError('El archivo PDF está truncado o carece de marcador %%EOF.');
  }

  const rawText = buffer.toString('latin1');
  const normalizedRaw = decodePdfHexNames(rawText);

  if (FORBIDDEN_PDF_TOKEN_REGEX.test(normalizedRaw)) {
    throw new MaliciousFileDetectedError(
      'El PDF contiene acciones activas, JavaScript o archivos incrustados no permitidos.',
    );
  }

  // Inspecciona streams FlateDecode de forma acotada contra zip-bombs.
  let inspectedStreams = 0;
  let totalInflatedBytes = 0;
  const streamRegex = /stream\r?\n([\s\S]*?)endstream/g;

  for (const match of rawText.matchAll(streamRegex)) {
    if (inspectedStreams >= PDF_MAX_STREAMS_TO_INSPECT) {
      break;
    }
    const chunk = match[1];
    if (!chunk || chunk.length === 0) {
      continue;
    }
    inspectedStreams += 1;

    try {
      const inflated = inflateSync(Buffer.from(chunk, 'latin1'), {
        maxOutputLength: PDF_MAX_SINGLE_INFLATE_BYTES,
      });
      totalInflatedBytes += inflated.byteLength;
      if (totalInflatedBytes > PDF_MAX_TOTAL_INFLATED_BYTES) {
        throw new MaliciousFileDetectedError(
          'El PDF excede el límite seguro de expansión de streams (posible bomba de compresión).',
        );
      }

      const decodedStream = decodePdfHexNames(inflated.toString('latin1'));
      if (FORBIDDEN_PDF_TOKEN_REGEX.test(decodedStream)) {
        throw new MaliciousFileDetectedError(
          'El PDF contiene scripts o acciones activas ocultas dentro de un stream comprimido.',
        );
      }
    } catch (error) {
      if (error instanceof MaliciousFileDetectedError) {
        throw error;
      }
      // Ignora streams de imagen/fuentes que no son FlateDecode válido.
    }
  }
}

function sha256Hex(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

/**
 * Servicio central de seguridad de archivos:
 * 1. Verifica tamaño y magic bytes reales (nunca confía en el Content-Type del cliente).
 * 2. Bloquea SVG, HTML, ejecutables, ZIPs y PDFs con JavaScript/acciones activas.
 * 3. Re-codifica imágenes con `sharp` para destruir EXIF, GPS y polyglots ocultos.
 */
@Injectable()
export class FileSecurityValidatorService implements FileSecurityValidatorPort {
  async validateAndSanitize(input: ValidateAndSanitizeFileInput): Promise<ValidatedFileArtifact> {
    const { buffer, profile, maxBytes } = input;

    if (buffer.byteLength === 0) {
      throw new InvalidFileContentError('El archivo está vacío.');
    }

    if (buffer.byteLength > maxBytes) {
      throw new ObjectStorageSizeExceededError(maxBytes);
    }

    const detected = detectFormatByMagicBytes(buffer);
    if (!detected) {
      throw new UnsupportedFileTypeError(
        profile === 'AVATAR'
          ? 'La foto de perfil debe ser una imagen válida (JPEG, PNG o WebP).'
          : 'Solo se permiten imágenes (JPEG, PNG, WebP) o documentos PDF.',
      );
    }

    if (profile === 'AVATAR' && detected.kind !== 'IMAGE') {
      throw new UnsupportedFileTypeError(
        'La foto de perfil solo admite imágenes JPEG, PNG o WebP (no PDF).',
      );
    }

    if (detected.kind === 'PDF') {
      inspectPdfBuffer(buffer);
      return {
        sanitizedBuffer: buffer,
        contentType: 'application/pdf',
        extension: 'pdf',
        sizeBytes: buffer.byteLength,
        sha256: sha256Hex(buffer),
      };
    }

    return this.validateAndReencodeImage(buffer, detected, profile);
  }

  private async validateAndReencodeImage(
    buffer: Buffer,
    detected: Extract<DetectedFormat, { kind: 'IMAGE' }>,
    profile: ValidateAndSanitizeFileInput['profile'],
  ): Promise<ValidatedFileArtifact> {
    const pixelLimit = profile === 'AVATAR' ? AVATAR_MAX_PIXELS : ATTACHMENT_MAX_PIXELS;

    try {
      const instance = sharp(buffer, {
        limitInputPixels: pixelLimit,
        failOn: 'error',
      });
      const metadata = await instance.metadata();

      const expectedSharpFormat = detected.ext === 'jpg' ? 'jpeg' : detected.ext;
      if (
        metadata.format !== expectedSharpFormat ||
        !metadata.width ||
        !metadata.height ||
        metadata.width > MAX_IMAGE_DIMENSION ||
        metadata.height > MAX_IMAGE_DIMENSION
      ) {
        throw new InvalidFileContentError(
          'La imagen está dañada o sus dimensiones exceden el límite seguro.',
        );
      }

      // Re-codificación limpia: sin `.withMetadata()` se eliminan EXIF, GPS, comentarios y polyglots.
      let sanitizedBuffer: Buffer;
      let outputMime: AllowedAttachmentMimeType;
      let outputExt: 'jpg' | 'png' | 'webp';

      if (profile === 'AVATAR') {
        sanitizedBuffer = await instance
          .rotate()
          .resize(512, 512, { fit: 'cover', withoutEnlargement: true })
          .webp({ quality: 85 })
          .toBuffer();
        outputMime = 'image/webp';
        outputExt = 'webp';
      } else {
        const pipeline = instance
          .rotate()
          .resize(2400, 2400, { fit: 'inside', withoutEnlargement: true });

        if (detected.ext === 'jpg') {
          sanitizedBuffer = await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
          outputMime = 'image/jpeg';
          outputExt = 'jpg';
        } else if (detected.ext === 'png') {
          sanitizedBuffer = await pipeline.png({ compressionLevel: 8 }).toBuffer();
          outputMime = 'image/png';
          outputExt = 'png';
        } else {
          sanitizedBuffer = await pipeline.webp({ quality: 88 }).toBuffer();
          outputMime = 'image/webp';
          outputExt = 'webp';
        }
      }

      return {
        sanitizedBuffer,
        contentType: outputMime,
        extension: outputExt,
        sizeBytes: sanitizedBuffer.byteLength,
        sha256: sha256Hex(sanitizedBuffer),
      };
    } catch (error) {
      if (error instanceof InvalidFileContentError || error instanceof MaliciousFileDetectedError) {
        throw error;
      }

      throw new InvalidFileContentError(
        'No se pudo decodificar la imagen; el archivo está corrupto o excede los límites de píxeles.',
      );
    }
  }
}
