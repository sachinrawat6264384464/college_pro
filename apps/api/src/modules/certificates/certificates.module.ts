import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module';
import {
  CertificateStorageService,
  CloudinaryCertificateStorageService,
} from './certificate-storage.service';
import { CertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

@Module({
  imports: [AuthorizationModule],
  controllers: [CertificatesController],
  providers: [
    CertificatesService,
    {
      provide: CertificateStorageService,
      useClass: CloudinaryCertificateStorageService,
    },
  ],
  exports: [CertificatesService, CertificateStorageService],
})
export class CertificatesModule {}
