import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

export enum CertificateAccessMode {
  PREVIEW = 'preview',
  DOWNLOAD = 'download',
}

export class CertificateAccessQueryDto {
  @ApiPropertyOptional({
    enum: CertificateAccessMode,
    default: CertificateAccessMode.PREVIEW,
    description: 'Use "preview" for inline viewing or "download" to set attachment disposition',
  })
  @IsOptional()
  @IsEnum(CertificateAccessMode)
  mode: CertificateAccessMode = CertificateAccessMode.PREVIEW;
}

export class ArchiveCertificateDto {
  @ApiPropertyOptional({ example: 'Replaced or invalidated by institutional audit' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
