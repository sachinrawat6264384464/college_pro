import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { EnrollmentStatus, StudentStatus } from '@cms/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/dto/pagination-query.dto';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

export enum StudentSortField {
  CREATED_AT = 'createdAt',
  ENROLLMENT_NUMBER = 'enrollmentNumber',
  ADMISSION_YEAR = 'admissionYear',
}

export class StudentQueryDto extends PaginationQueryDto {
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
  @IsUUID()
  semesterId?: string;

  @ApiPropertyOptional({ enum: StudentStatus })
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;

  @ApiPropertyOptional({ enum: StudentSortField, default: StudentSortField.CREATED_AT })
  @IsOptional()
  @IsEnum(StudentSortField)
  sortBy: StudentSortField = StudentSortField.CREATED_AT;
}

export class CreateStudentDto {
  @ApiProperty({ example: 'student@college.edu' })
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ example: 'Aarav Mehta' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName!: string;

  @ApiPropertyOptional({ example: '+91-9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({
    minLength: 8,
    maxLength: 128,
    description: 'Optional initial password; auto-generated if omitted',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must include uppercase, lowercase, number, and special character',
  })
  password?: string;

  @ApiProperty({ example: '2026CSE001' })
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  enrollmentNumber!: string;

  @ApiPropertyOptional({ example: 'CSE-A-01' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rollNumber?: string;

  @ApiProperty({ example: 2026 })
  @Type(() => Number)
  @IsInt()
  @Min(1980)
  @Max(2100)
  admissionYear!: number;

  @ApiPropertyOptional({ example: '2007-05-14' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  gender?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  guardianName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  guardianPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty()
  @IsUUID()
  academicYearId!: string;

  @ApiProperty()
  @IsUUID()
  sectionId!: string;

  @ApiProperty()
  @IsUUID()
  semesterId!: string;
}

export class UpdateStudentAdminDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  fullName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rollNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  gender?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  guardianName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(32)
  guardianPhone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;
}

/**
 * ADR-012: Students may update only permitted contact info (phone and avatarUrl/photo).
 */
export class UpdateStudentSelfContactDto {
  @ApiPropertyOptional({ example: '+91-9876543210' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string;

  @ApiPropertyOptional({ example: 'https://res.cloudinary.com/demo/image/upload/avatar.jpg' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  avatarUrl?: string;
}

export class PromoteStudentEnrollmentDto {
  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty()
  @IsUUID()
  academicYearId!: string;

  @ApiProperty()
  @IsUUID()
  sectionId!: string;

  @ApiProperty()
  @IsUUID()
  semesterId!: string;

  @ApiPropertyOptional({
    enum: EnrollmentStatus,
    default: EnrollmentStatus.PROMOTED,
    description: 'Status to assign to any currently active previous enrollment',
  })
  @IsOptional()
  @IsEnum(EnrollmentStatus)
  previousEnrollmentOutcome: EnrollmentStatus = EnrollmentStatus.PROMOTED;
}

export class UpdateStudentStatusDto {
  @ApiProperty({ enum: StudentStatus })
  @IsEnum(StudentStatus)
  status!: StudentStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class StudentCredentialsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  semesterId?: string;

  @ApiPropertyOptional({ enum: ['ALL', 'PENDING', 'GENERATED', 'EMAILED', 'ACTIVATED'] })
  @IsOptional()
  @IsString()
  credentialStatus?: 'ALL' | 'PENDING' | 'GENERATED' | 'EMAILED' | 'ACTIVATED';
}

export class IssueStudentCredentialsDto {
  @ApiPropertyOptional({ description: 'Optional semester filter within coordinator scope' })
  @IsOptional()
  @IsUUID()
  semesterId?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'When true, generates credentials only for students without an active issued password',
  })
  @IsOptional()
  @IsBoolean()
  onlyMissing?: boolean = true;

  @ApiPropertyOptional({
    default: false,
    description: 'When true, regenerates passwords for all targeted students (use with caution)',
  })
  @IsOptional()
  @IsBoolean()
  regenerateAll?: boolean = false;

  @ApiPropertyOptional({ type: [String], description: 'Optional specific student profile IDs' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  studentIds?: string[];
}

export class SendStudentCredentialsEmailDto {
  @ApiPropertyOptional({ description: 'Optional semester filter within coordinator scope' })
  @IsOptional()
  @IsUUID()
  semesterId?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'When true, skips students who already received a credential email',
  })
  @IsOptional()
  @IsBoolean()
  onlyUnsent?: boolean = false;

  @ApiPropertyOptional({ type: [String], description: 'Optional specific student profile IDs' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('4', { each: true })
  studentIds?: string[];
}

export class BulkImportCommitOptionsDto {
  @ApiPropertyOptional({
    description: 'Optional shared initial password; if omitted, unique secure passwords are generated per student',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(STRONG_PASSWORD_REGEX, {
    message: 'Password must include uppercase, lowercase, number, and special character',
  })
  defaultPassword?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  sendPasswordResetEmails?: boolean;
}
