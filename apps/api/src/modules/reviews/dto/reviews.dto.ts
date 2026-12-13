import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { SubmissionStatus } from '@cms/shared';
import { PaginationQueryDto } from '../../../core/dto/pagination-query.dto';

function parseOptionalBoolean({ value }: { value: unknown }): boolean | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (value === true || value === 'true' || value === '1') {
    return true;
  }
  if (value === false || value === 'false' || value === '0') {
    return false;
  }
  return value as boolean;
}

export enum ReviewQueueSortField {
  SUBMITTED_AT = 'submittedAt',
  CREATED_AT = 'createdAt',
  ACHIEVEMENT_DATE = 'achievementDate',
  LAST_REVIEWED_AT = 'lastReviewedAt',
}

export enum OverrideDecisionStatus {
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CHANGES_REQUESTED = 'CHANGES_REQUESTED',
}

export class ReviewQueueQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SubmissionStatus })
  @IsOptional()
  @IsEnum(SubmissionStatus)
  status?: SubmissionStatus;

  @ApiPropertyOptional({
    default: false,
    description: 'When true and no status filter is given, includes finalized decisions alongside pending queue',
  })
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeDecided?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  semesterId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sectionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  isLate?: boolean;

  @ApiPropertyOptional({ description: 'Filter submissions containing duplicate-flagged certificates' })
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  hasDuplicateWarning?: boolean;

  @ApiPropertyOptional({ enum: ReviewQueueSortField, default: ReviewQueueSortField.SUBMITTED_AT })
  @IsOptional()
  @IsEnum(ReviewQueueSortField)
  sortBy: ReviewQueueSortField = ReviewQueueSortField.SUBMITTED_AT;
}

export class ApproveSubmissionDto {
  @ApiPropertyOptional({ example: 'Verified original certificate with organizer details.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  remarks?: string;
}

export class MandatoryRemarksDecisionDto {
  @ApiProperty({ example: 'Certificate image is cropped; please upload full PDF with seal.' })
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  remarks!: string;
}

export class AdminOverrideSubmissionDto {
  @ApiProperty({ enum: OverrideDecisionStatus, example: OverrideDecisionStatus.APPROVED })
  @IsEnum(OverrideDecisionStatus)
  decision!: OverrideDecisionStatus;

  @ApiProperty({ example: 'Verified offline with college event dean after coordinator error.' })
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  overrideReason!: string;

  @ApiPropertyOptional({ example: 'Approved by College Admin following dean confirmation.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  remarks?: string;
}
