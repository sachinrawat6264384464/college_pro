import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as path from 'node:path';

export interface UploadedCertificateFile {
  originalname?: string;
  mimetype?: string;
  size?: number;
  buffer: Buffer;
}

export interface ValidatedCertificatePayload {
  buffer: Buffer;
  originalFilename: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  extension: 'pdf' | 'jpg' | 'png';
  resourceType: 'raw' | 'image';
  byteSize: number;
  sha256Hash: string;
}

interface DetectedSignature {
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  extension: 'pdf' | 'jpg' | 'png';
  allowedExtensions: readonly string[];
  resourceType: 'raw' | 'image';
}

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const; // .PNG....
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;

function startsWithBytes(buffer: Buffer, signature: readonly number[]): boolean {
  if (buffer.length < signature.length) {
    return false;
  }
  for (let i = 0; i < signature.length; i += 1) {
    if (buffer[i] !== signature[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Inspects actual file magic bytes rather than trusting client headers or extensions.
 */
export function detectCertificateSignature(buffer: Buffer): DetectedSignature | null {
  if (startsWithBytes(buffer, PDF_MAGIC)) {
    return {
      mimeType: 'application/pdf',
      extension: 'pdf',
      allowedExtensions: ['.pdf'],
      resourceType: 'raw',
    };
  }
  if (startsWithBytes(buffer, PNG_MAGIC)) {
    return {
      mimeType: 'image/png',
      extension: 'png',
      allowedExtensions: ['.png'],
      resourceType: 'image',
    };
  }
  if (startsWithBytes(buffer, JPEG_MAGIC)) {
    return {
      mimeType: 'image/jpeg',
      extension: 'jpg',
      allowedExtensions: ['.jpg', '.jpeg'],
      resourceType: 'image',
    };
  }
  return null;
}

export function normalizeDeclaredMimeType(rawMime?: string): string | null {
  if (!rawMime) {
    return null;
  }
  const base = rawMime.toLowerCase().split(';')[0]?.trim() ?? '';
  if (!base) {
    return null;
  }
  return base === 'image/jpg' ? 'image/jpeg' : base;
}

export function sanitizeCertificateFilename(
  rawName: string | undefined,
  fallbackExtension: 'pdf' | 'jpg' | 'png',
): string {
  const leaf = (rawName ?? '').replace(/\\/g, '/').split('/').pop() ?? '';
  const withoutControls = Array.from(leaf)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      return code < 32 || code === 127 ? '_' : ch;
    })
    .join('');
  const cleaned = withoutControls
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || /^\.+$/.test(cleaned)) {
    return `certificate.${fallbackExtension}`;
  }

  const parsed = path.posix.parse(cleaned);
  const safeBase = (parsed.name || 'certificate').slice(0, 200);
  const ext = parsed.ext.toLowerCase();
  return `${safeBase}${ext || `.${fallbackExtension}`}`.slice(0, 255);
}

/**
 * Validates size, magic-byte file signature, declared MIME consistency,
 * extension consistency, filename safety, and computes SHA-256 content digest.
 */
export function validateAndInspectCertificateFile(
  file: UploadedCertificateFile | undefined,
  maxBytes: number,
): ValidatedCertificatePayload {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    throw new BadRequestException('Certificate file is required');
  }

  const byteSize = file.buffer.length;
  if (byteSize === 0) {
    throw new BadRequestException('Uploaded certificate file is empty');
  }

  if (byteSize > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(2).replace(/\.00$/, '');
    throw new BadRequestException(`Certificate file exceeds maximum allowed size of ${maxMb} MB`);
  }

  const detected = detectCertificateSignature(file.buffer);
  if (!detected) {
    throw new BadRequestException(
      'Unsupported or invalid file content. Only valid PDF, JPG, and PNG certificates are allowed',
    );
  }

  const declaredMime = normalizeDeclaredMimeType(file.mimetype);
  if (declaredMime && declaredMime !== detected.mimeType) {
    throw new BadRequestException(
      `Declared file MIME type "${declaredMime}" does not match actual "${detected.mimeType}" file signature`,
    );
  }

  const leafName = (file.originalname ?? '').replace(/\\/g, '/').split('/').pop() ?? '';
  const rawExt = path.posix.extname(leafName).toLowerCase();
  if (rawExt && !detected.allowedExtensions.includes(rawExt)) {
    throw new BadRequestException(
      `File extension "${rawExt}" does not match actual "${detected.mimeType}" file signature`,
    );
  }

  const sha256Hash = createHash('sha256').update(file.buffer).digest('hex');

  return {
    buffer: file.buffer,
    originalFilename: sanitizeCertificateFilename(file.originalname, detected.extension),
    mimeType: detected.mimeType,
    extension: detected.extension,
    resourceType: detected.resourceType,
    byteSize,
    sha256Hash,
  };
}
