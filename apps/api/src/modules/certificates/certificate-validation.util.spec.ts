import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  detectCertificateSignature,
  sanitizeCertificateFilename,
  validateAndInspectCertificateFile,
} from './certificate-validation.util';

const PDF_BUFFER = Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
const PNG_BUFFER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BUFFER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

describe('certificate-validation.util', () => {
  const maxBytes = 5 * 1024 * 1024;

  it('validates PDF, PNG, and JPEG files by magic bytes and computes SHA-256', () => {
    const pdf = validateAndInspectCertificateFile(
      {
        originalname: '../../hack/My Winner Cert?.pdf',
        mimetype: 'application/pdf',
        buffer: PDF_BUFFER,
      },
      maxBytes,
    );

    expect(pdf.mimeType).toBe('application/pdf');
    expect(pdf.extension).toBe('pdf');
    expect(pdf.resourceType).toBe('raw');
    expect(pdf.byteSize).toBe(PDF_BUFFER.length);
    expect(pdf.originalFilename).toBe('My Winner Cert_.pdf');
    expect(pdf.sha256Hash).toBe(createHash('sha256').update(PDF_BUFFER).digest('hex'));

    const png = validateAndInspectCertificateFile(
      {
        originalname: 'award.png',
        mimetype: 'image/png',
        buffer: PNG_BUFFER,
      },
      maxBytes,
    );
    expect(png.mimeType).toBe('image/png');
    expect(png.resourceType).toBe('image');

    const jpg = validateAndInspectCertificateFile(
      {
        originalname: 'photo.JPEG',
        mimetype: 'image/jpg',
        buffer: JPEG_BUFFER,
      },
      maxBytes,
    );
    expect(jpg.mimeType).toBe('image/jpeg');
    expect(jpg.extension).toBe('jpg');
    expect(jpg.resourceType).toBe('image');
  });

  it('rejects empty or missing files and files exceeding maxBytes', () => {
    expect(() => validateAndInspectCertificateFile(undefined, maxBytes)).toThrow(BadRequestException);
    expect(() =>
      validateAndInspectCertificateFile(
        { originalname: 'empty.pdf', mimetype: 'application/pdf', buffer: Buffer.alloc(0) },
        maxBytes,
      ),
    ).toThrow(BadRequestException);

    const oversized = Buffer.concat([PDF_BUFFER, Buffer.alloc(1024)]);
    expect(() =>
      validateAndInspectCertificateFile(
        { originalname: 'big.pdf', mimetype: 'application/pdf', buffer: oversized },
        100,
      ),
    ).toThrow(/maximum allowed size/i);
  });

  it('rejects executable/script spoofing disguised as PDF or PNG', () => {
    const exeSpoof = Buffer.from('MZ\x90\x00\x03\x00\x00\x00');
    expect(detectCertificateSignature(exeSpoof)).toBeNull();

    expect(() =>
      validateAndInspectCertificateFile(
        { originalname: 'malware.pdf', mimetype: 'application/pdf', buffer: exeSpoof },
        maxBytes,
      ),
    ).toThrow(BadRequestException);

    const svgSpoof = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(() =>
      validateAndInspectCertificateFile(
        { originalname: 'xss.png', mimetype: 'image/png', buffer: svgSpoof },
        maxBytes,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects declared MIME type mismatch and file extension mismatch', () => {
    // PNG bytes claiming application/pdf
    expect(() =>
      validateAndInspectCertificateFile(
        { originalname: 'fake.png', mimetype: 'application/pdf', buffer: PNG_BUFFER },
        maxBytes,
      ),
    ).toThrow(/MIME type/i);

    // PDF bytes with .jpg extension
    expect(() =>
      validateAndInspectCertificateFile(
        { originalname: 'spoof.jpg', mimetype: 'application/pdf', buffer: PDF_BUFFER },
        maxBytes,
      ),
    ).toThrow(/extension/i);
  });

  it('sanitizes unsafe filenames safely', () => {
    expect(sanitizeCertificateFilename('C:\\fakepath\\..\\cert.pdf', 'pdf')).toBe('cert.pdf');
    expect(sanitizeCertificateFilename('...', 'png')).toBe('certificate.png');
    expect(sanitizeCertificateFilename('', 'jpg')).toBe('certificate.jpg');
  });
});
