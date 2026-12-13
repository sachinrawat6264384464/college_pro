import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  AnnouncementStatus,
  NotificationPriority,
  NotificationType,
  RoleCode,
} from '@cms/shared';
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

export enum NotificationSortField {
  CREATED_AT = 'createdAt',
  PRIORITY = 'priority',
}

export class NotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  isRead?: boolean;

  @ApiPropertyOptional({ enum: NotificationType })
  @IsOptional()
  @IsEnum(NotificationType)
  type?: NotificationType;

  @ApiPropertyOptional({ enum: NotificationPriority })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority?: NotificationPriority;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeExpired?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({ enum: NotificationSortField, default: NotificationSortField.CREATED_AT })
  @IsOptional()
  @IsEnum(NotificationSortField)
  sortBy: NotificationSortField = NotificationSortField.CREATED_AT;
}

export class UpdateNotificationPreferencesDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  inAppEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  announcementEmailEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  deadlineRemindersEnabled?: boolean;
}

export class DispatchDeadlineRemindersDto {
  @ApiPropertyOptional({ default: 72, minimum: 1, maximum: 336 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(336)
  withinHours: number = 72;
}

export enum AnnouncementSortField {
  PUBLISHED_AT = 'publishedAt',
  CREATED_AT = 'createdAt',
  PRIORITY = 'priority',
}

export class CreateAnnouncementDto {
  @ApiProperty({ example: 'Semester 6 Achievement Submission Deadline Extended' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title!: string;

  @ApiProperty({ example: 'All CSE students may upload certificates until 25 Oct.' })
  @IsString()
  @MinLength(5)
  @MaxLength(10000)
  content!: string;

  @ApiPropertyOptional({ example: 'ACADEMIC', default: 'GENERAL' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  category: string = 'GENERAL';

  @ApiPropertyOptional({ enum: NotificationPriority, default: NotificationPriority.NORMAL })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority: NotificationPriority = NotificationPriority.NORMAL;

  @ApiPropertyOptional({ description: 'Omit or null for institution-wide (Admin only); required for HOD' })
  @IsOptional()
  @IsUUID()
  departmentId?: string | null;

  @ApiPropertyOptional({ enum: RoleCode, isArray: true, default: [] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(RoleCode, { each: true })
  targetRoles: RoleCode[] = [];

  @ApiPropertyOptional({ example: '2026-10-15T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @ApiPropertyOptional({ example: '2026-11-01T23:59:59.000Z' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  publishNow?: boolean;

  @ApiPropertyOptional({ example: '2026-10-16T09:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  scheduledFor?: string;
}

export class UpdateAnnouncementDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(10000)
  content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  category?: string;

  @ApiPropertyOptional({ enum: NotificationPriority })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority?: NotificationPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string | null;

  @ApiPropertyOptional({ enum: RoleCode, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsEnum(RoleCode, { each: true })
  targetRoles?: RoleCode[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startsAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}

export class PublishAnnouncementDto {
  @ApiPropertyOptional({
    description: 'Optional future ISO timestamp to schedule publication; omit to publish immediately',
  })
  @IsOptional()
  @IsDateString()
  scheduledFor?: string;
}

export class AnnouncementQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AnnouncementStatus })
  @IsOptional()
  @IsEnum(AnnouncementStatus)
  status?: AnnouncementStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  category?: string;

  @ApiPropertyOptional({ enum: NotificationPriority })
  @IsOptional()
  @IsEnum(NotificationPriority)
  priority?: NotificationPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  unreadOnly?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'Admins and HODs can pass true to view manageable drafts, scheduled, and archived announcements',
  })
  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeManageView?: boolean;

  @ApiPropertyOptional({ enum: AnnouncementSortField, default: AnnouncementSortField.PUBLISHED_AT })
  @IsOptional()
  @IsEnum(AnnouncementSortField)
  sortBy: AnnouncementSortField = AnnouncementSortField.PUBLISHED_AT;
}
