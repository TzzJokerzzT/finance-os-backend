import { DomainError } from '../../domain/domain-error.js';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  ...ALLOWED_IMAGE_MIME_TYPES,
  'application/pdf',
] as const;
export type AllowedAttachmentMimeType = (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number];

export type FileValidationProfile = 'AVATAR' | 'TRANSACTION_ATTACHMENT';

export class UnsupportedFileTypeError extends DomainError {
  readonly code = 'UNSUPPORTED_FILE_TYPE';

  constructor(
    message = 'Tipo de archivo no permitido. Solo se aceptan imágenes (JPEG, PNG, WebP) o PDF según el recurso.',
  ) {
    super(message);
  }
}

export class InvalidFileContentError extends DomainError {
  readonly code = 'INVALID_FILE_CONTENT';

  constructor(
    message = 'El archivo está corrupto o su contenido real no coincide con un formato válido.',
  ) {
    super(message);
  }
}

export class MaliciousFileDetectedError extends DomainError {
  readonly code = 'MALICIOUS_FILE_DETECTED';

  constructor(
    message = 'El archivo fue rechazado por contener código activo, scripts o contenido potencialmente malicioso.',
  ) {
    super(message);
  }
}

export interface ValidateAndSanitizeFileInput {
  buffer: Buffer;
  profile: FileValidationProfile;
  maxBytes: number;
  declaredContentType?: string;
}

export interface ValidatedFileArtifact {
  sanitizedBuffer: Buffer;
  contentType: AllowedAttachmentMimeType;
  extension: 'jpg' | 'png' | 'webp' | 'pdf';
  sizeBytes: number;
  sha256: string;
}

export interface FileSecurityValidatorPort {
  validateAndSanitize(input: ValidateAndSanitizeFileInput): Promise<ValidatedFileArtifact>;
}

export const FILE_SECURITY_VALIDATOR = Symbol('FILE_SECURITY_VALIDATOR');

export function sanitizeOriginalFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? 'archivo';
  let filtered = '';
  for (let i = 0; i < base.length; i += 1) {
    const code = base.charCodeAt(i);
    const ch = base[i] ?? '_';
    if (code <= 0x1f || code === 0x7f || '"<>|:*?'.includes(ch)) {
      filtered += '_';
    } else {
      filtered += ch;
    }
  }
  const cleaned = filtered.replace(/\s+/g, ' ').trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return 'archivo';
  }

  return cleaned.slice(0, 120);
}
