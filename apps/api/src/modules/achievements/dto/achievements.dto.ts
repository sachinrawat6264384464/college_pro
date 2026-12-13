import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AchievementLevel, SubmissionStatus } from '@cms/shared';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/dto/pagination-query.dto';

function parseOptionalBoolean({ value }: { value: unknown }): boolean | undefined {
  if (value === 'true' || value === true) return true;
  if (value === 'false' || value === false) return false;
  return undefined;
}

export class CategoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  isActive?: boolean;
}

export class CreateAchievementCategoryDto {
  @ApiProperty({ example: 'HACKATHON' })
  @IsString()
  @MinLength(2)
  @MaxLength(48)
  code!: string;

  @ApiProperty({ example: 'Hackathons & Coding Competitions' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  requiresCertificate: boolean = true;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxPoints?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  rulesJson?: Record<string, unknown>;
}

export class UpdateAchievementCategoryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  requiresCertificate?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxPoints?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  rulesJson?: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AchievementCatalogQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: AchievementLevel })
  @IsOptional()
  @IsEnum(AchievementLevel)
  level?: AchievementLevel;
}

export class CreateAchievementCatalogDto {
  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiProperty({ example: 'Smart India Hackathon 2026' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ example: 'Ministry of Education' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  organizerName!: string;

  @ApiPropertyOptional({ enum: AchievementLevel, default: AchievementLevel.COLLEGE })
  @IsOptional()
  @IsEnum(AchievementLevel)
  level: AchievementLevel = AchievementLevel.COLLEGE;

  @ApiProperty({ example: '2026-10-15' })
  @IsDateString()
  eventDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;
}

export enum SubmissionSortField {
  CREATED_AT = 'createdAt',
  SUBMITTED_AT = 'submittedAt',
  ACHIEVEMENT_DATE = 'achievementDate',
  STATUS = 'status',
}

export class SubmissionQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SubmissionStatus })
  @IsOptional()
  @IsEnum(SubmissionStatus)
  status?: SubmissionStatus;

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

  @ApiPropertyOptional({ enum: SubmissionSortField, default: SubmissionSortField.CREATED_AT })
  @IsOptional()
  @IsEnum(SubmissionSortField)
  sortBy: SubmissionSortField = SubmissionSortField.CREATED_AT;
}

export class CreateSubmissionDto {
  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional({ description: 'Optional specific enrollment ID belonging to the student' })
  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  achievementId?: string;

  @ApiProperty({ example: 'National Cloud Hackathon' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  eventName!: string;

  @ApiProperty({ example: 'IEEE India Council' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  organizerName!: string;

  @ApiPropertyOptional({ enum: AchievementLevel, default: AchievementLevel.COLLEGE })
  @IsOptional()
  @IsEnum(AchievementLevel)
  level: AchievementLevel = AchievementLevel.COLLEGE;

  @ApiProperty({ example: '2026-10-12' })
  @IsDateString()
  achievementDate!: string;

  @ApiPropertyOptional({ example: '1st Runner Up' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  positionOrAward?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  submitNow?: boolean;
}

export class UpdateSubmissionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  achievementId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  eventName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  organizerName?: string;

  @ApiPropertyOptional({ enum: AchievementLevel })
  @IsOptional()
  @IsEnum(AchievementLevel)
  level?: AchievementLevel;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  achievementDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  positionOrAward?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;
}
