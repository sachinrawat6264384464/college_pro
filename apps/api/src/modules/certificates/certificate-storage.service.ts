import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { Readable } from 'node:stream';

export interface CertificateUploadRequest {
  buffer: Buffer;
  folder: string;
  publicId: string;
  resourceType: 'image' | 'raw';
  extension: 'pdf' | 'jpg' | 'png';
}

export interface CertificateUploadResult {
  publicId: string;
  resourceType: 'image' | 'raw';
  deliveryType: 'authenticated';
  bytes: number;
}

export interface CertificateDeleteRequest {
  publicId: string;
  resourceType: 'image' | 'raw';
  deliveryType: 'authenticated';
}

export interface CertificateSignedUrlRequest {
  publicId: string;
  resourceType: 'image' | 'raw';
  deliveryType: 'authenticated';
  extension: string;
  expiresAtUnix: number;
  attachment: boolean;
}

export abstract class CertificateStorageService {
  abstract isConfigured(): boolean;
  abstract upload(input: CertificateUploadRequest): Promise<CertificateUploadResult>;
  abstract delete(input: CertificateDeleteRequest): Promise<void>;
  abstract createSignedAccessUrl(input: CertificateSignedUrlRequest): string;
}

@Injectable()
export class CloudinaryCertificateStorageService extends CertificateStorageService {
  private readonly logger = new Logger(CloudinaryCertificateStorageService.name);
  private readonly cloudName?: string;
  private readonly apiKey?: string;
  private readonly apiSecret?: string;

  constructor(private readonly configService: ConfigService) {
    super();
    this.cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME')?.trim() || undefined;
    this.apiKey = this.configService.get<string>('CLOUDINARY_API_KEY')?.trim() || undefined;
    this.apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET')?.trim() || undefined;

    if (this.isConfigured()) {
      cloudinary.config({
        cloud_name: this.cloudName,
        api_key: this.apiKey,
        api_secret: this.apiSecret,
        secure: true,
      });
    } else {
      const nodeEnv = this.configService.get<string>('NODE_ENV') ?? 'development';
      if (nodeEnv === 'production') {
        this.logger.warn(
          'Cloudinary credentials are not configured; certificate upload and delivery endpoints will return 503',
        );
      }
    }
  }

  isConfigured(): boolean {
    return Boolean(this.cloudName && this.apiKey && this.apiSecret);
  }

  private assertConfigured(): void {
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'Certificate object storage (Cloudinary) is not configured',
      );
    }
  }

  async upload(input: CertificateUploadRequest): Promise<CertificateUploadResult> {
    this.assertConfigured();

    // Raw assets preserve exact extension in public_id for reliable authenticated download URLs
    const normalizedPublicId =
      input.resourceType === 'raw' && !input.publicId.endsWith(`.${input.extension}`)
        ? `${input.publicId}.${input.extension}`
        : input.publicId;

    return new Promise<CertificateUploadResult>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          cloud_name: this.cloudName,
          api_key: this.apiKey,
          api_secret: this.apiSecret,
          folder: input.folder,
          public_id: normalizedPublicId,
          resource_type: input.resourceType,
          type: 'authenticated',
          access_mode: 'authenticated',
          overwrite: false,
          unique_filename: false,
          use_filename: false,
          invalidate: true,
        },
        (error, result) => {
          if (error || !result) {
            this.logger.error(
              `Cloudinary upload failed for publicId=${normalizedPublicId}: ${error?.message ?? 'empty response'}`,
            );
            reject(new BadGatewayException('Failed to store certificate in object storage'));
            return;
          }

          resolve({
            publicId: result.public_id,
            resourceType: input.resourceType,
            deliveryType: 'authenticated',
            bytes: result.bytes ?? input.buffer.length,
          });
        },
      );

      Readable.from(input.buffer).pipe(uploadStream);
    });
  }

  async delete(input: CertificateDeleteRequest): Promise<void> {
    this.assertConfigured();

    try {
      cloudinary.config({
        cloud_name: this.cloudName,
        api_key: this.apiKey,
        api_secret: this.apiSecret,
        secure: true,
      });

      await cloudinary.uploader.destroy(input.publicId, {
        resource_type: input.resourceType,
        type: input.deliveryType,
        invalidate: true,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Cloudinary asset cleanup failed for publicId=${input.publicId}: ${message}`,
      );
      throw new BadGatewayException('Failed to delete certificate asset from object storage');
    }
  }

  createSignedAccessUrl(input: CertificateSignedUrlRequest): string {
    this.assertConfigured();

    cloudinary.config({
      cloud_name: this.cloudName,
      api_key: this.apiKey,
      api_secret: this.apiSecret,
      secure: true,
    });

    const format = input.resourceType === 'raw' ? '' : input.extension;
    return cloudinary.utils.private_download_url(input.publicId, format, {
      resource_type: input.resourceType,
      type: input.deliveryType,
      expires_at: input.expiresAtUnix,
      attachment: input.attachment,
    });
  }
}
