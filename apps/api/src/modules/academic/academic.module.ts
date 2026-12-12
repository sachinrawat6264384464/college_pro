import { Module } from '@nestjs/common';
import { AcademicController } from './academic.controller';
import { AcademicService } from './academic.service';
import { DepartmentsController } from './departments.controller';

@Module({
  controllers: [DepartmentsController, AcademicController],
  providers: [AcademicService],
  exports: [AcademicService],
})
export class AcademicModule {}
