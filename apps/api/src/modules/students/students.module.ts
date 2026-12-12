import { Module } from '@nestjs/common';
import { BulkImportService } from './bulk-import.service';
import { StudentsController } from './students.controller';
import { StudentsService } from './students.service';

@Module({
  controllers: [StudentsController],
  providers: [StudentsService, BulkImportService],
  exports: [StudentsService, BulkImportService],
})
export class StudentsModule {}
