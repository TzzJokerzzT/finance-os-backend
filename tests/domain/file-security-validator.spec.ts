import { deflateSync } from 'node:zlib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import {
  InvalidFileContentError,
  MaliciousFileDetectedError,
  sanitizeOriginalFilename,
  UnsupportedFileTypeError,
} from '../../src/shared/application/ports/file-security-validator.port.js';
import { ObjectStorageSizeExceededError } from '../../src/shared/application/ports/object-storage.port.js';
import { FileSecurityValidatorService } from '../../src/shared/infrastructure/storage/file-security-validator.service.js';

async function makeCleanImage(format: 'jpeg' | 'png' | 'webp'): Promise<Buffer> {
  const base = sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 20, g: 120, b: 220 } },
  });
  if (format === 'jpeg') return base.jpeg().toBuffer();
  if (format === 'png') return base.png().toBuffer();
  return base.webp().toBuffer();
}

function makeMinimalPdf(extraObjects = ''): Buffer {
  return Buffer.from(
    `%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${extraObjects} >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`,
    'latin1',
  );
}

describe('FileSecurityValidatorService', () => {
  const validator = new FileSecurityValidatorService();

  it('valida y re-codifica imágenes JPEG/PNG/WebP limpias, destruyendo payload polyglot al final', async () => {
    const rawPng = await makeCleanImage('png');
    const polyglotPng = Buffer.concat([rawPng, Buffer.from('<script>alert(1)</script>', 'utf8')]);

    const attachmentResult = await validator.validateAndSanitize({
      buffer: polyglotPng,
      profile: 'TRANSACTION_ATTACHMENT',
      maxBytes: 10_485_760,
    });
    expect(attachmentResult.contentType).toBe('image/png');
    expect(attachmentResult.extension).toBe('png');
    expect(attachmentResult.sanitizedBuffer.toString('utf8')).not.toContain('<script>');
    expect(attachmentResult.sha256).toMatch(/^[a-f0-9]{64}$/);

    // En perfil AVATAR convierte siempre a WebP limpio
    const rawJpeg = await makeCleanImage('jpeg');
    const avatarResult = await validator.validateAndSanitize({
      buffer: rawJpeg,
      profile: 'AVATAR',
      maxBytes: 5_242_880,
    });
    expect(avatarResult.contentType).toBe('image/webp');
    expect(avatarResult.extension).toBe('webp');
    expect(avatarResult.sanitizedBuffer.subarray(0, 4).toString('ascii')).toBe('RIFF');
  });

  it('acepta PDFs legítimos en adjuntos pero los rechaza en foto de perfil', async () => {
    const cleanPdf = makeMinimalPdf();

    const attachment = await validator.validateAndSanitize({
      buffer: cleanPdf,
      profile: 'TRANSACTION_ATTACHMENT',
      maxBytes: 10_485_760,
    });
    expect(attachment.contentType).toBe('application/pdf');
    expect(attachment.extension).toBe('pdf');

    await expect(
      validator.validateAndSanitize({
        buffer: cleanPdf,
        profile: 'AVATAR',
        maxBytes: 5_242_880,
      }),
    ).rejects.toBeInstanceOf(UnsupportedFileTypeError);
  });

  it('rechaza SVG, HTML, ejecutables (MZ/ELF) y archivos ZIP disfrazados', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const html = Buffer.from('<!DOCTYPE html><html><script>evil()</script></html>');
    const exe = Buffer.from([
      0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00,
    ]);
    const zip = Buffer.from([
      0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00, 0x08, 0x00, 0x00, 0x00,
    ]);

    for (const payload of [svg, html, exe, zip]) {
      await expect(
        validator.validateAndSanitize({
          buffer: payload,
          profile: 'TRANSACTION_ATTACHMENT',
          maxBytes: 10_485_760,
        }),
      ).rejects.toBeInstanceOf(MaliciousFileDetectedError);
    }
  });

  it('bloquea PDFs maliciosos con JavaScript, nombres hex ofuscados, OpenAction, EmbeddedFile o payload en FlateDecode', async () => {
    const pdfJs = makeMinimalPdf('/Names << /JavaScript 3 0 R >>');
    const pdfHexObfuscated = makeMinimalPdf(
      '/Open#41ction << /S /J#61vaScript /J#53 (app.alert(1)) >>',
    );
    const pdfEmbedded = makeMinimalPdf('/EmbeddedFiles 4 0 R');

    const compressedEvil = deflateSync(Buffer.from('<< /S /JavaScript /JS (evil()) >>', 'latin1'));
    const pdfCompressedStream = Buffer.concat([
      Buffer.from('%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n', 'latin1'),
      compressedEvil,
      Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
    ]);

    for (const badPdf of [pdfJs, pdfHexObfuscated, pdfEmbedded, pdfCompressedStream]) {
      await expect(
        validator.validateAndSanitize({
          buffer: badPdf,
          profile: 'TRANSACTION_ATTACHMENT',
          maxBytes: 10_485_760,
        }),
      ).rejects.toBeInstanceOf(MaliciousFileDetectedError);
    }
  });

  it('rechaza PDFs truncados, imágenes corruptas, archivos vacíos y excesos de tamaño', async () => {
    await expect(
      validator.validateAndSanitize({
        buffer: Buffer.alloc(0),
        profile: 'TRANSACTION_ATTACHMENT',
        maxBytes: 1024,
      }),
    ).rejects.toBeInstanceOf(InvalidFileContentError);

    await expect(
      validator.validateAndSanitize({
        buffer: Buffer.from('%PDF-1.7\nsin marcador de cierre'),
        profile: 'TRANSACTION_ATTACHMENT',
        maxBytes: 1024,
      }),
    ).rejects.toBeInstanceOf(InvalidFileContentError);

    const fakePng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
    ]);
    await expect(
      validator.validateAndSanitize({
        buffer: fakePng,
        profile: 'AVATAR',
        maxBytes: 1024,
      }),
    ).rejects.toBeInstanceOf(InvalidFileContentError);

    const cleanPdf = makeMinimalPdf();
    await expect(
      validator.validateAndSanitize({
        buffer: cleanPdf,
        profile: 'TRANSACTION_ATTACHMENT',
        maxBytes: 20,
      }),
    ).rejects.toBeInstanceOf(ObjectStorageSizeExceededError);
  });

  it('sanitiza nombres de archivo contra path traversal y caracteres de control', () => {
    expect(sanitizeOriginalFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeOriginalFilename('C:\\fakepath\\factura "marzo".pdf')).toBe(
      'factura _marzo_.pdf',
    );
    expect(sanitizeOriginalFilename('..')).toBe('archivo');
  });
});
