import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { BulkImportService } from './bulk-import.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  imports: [MailModule],
  controllers: [StudentsController],
  providers: [StudentsService, BulkImportService],
  exports: [StudentsService, BulkImportService],
})
export class StudentsModule {}
