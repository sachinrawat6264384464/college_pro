import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  EnrollmentStatus,
  NotificationPriority,
  ReportFormat,
  ReportJobStatus,
  ReportType,
  RoleCode,
  SubmissionStatus,
} from '@cms/shared';
import {
  buildPaginationMeta,
  getPaginationParams,
  SortOrder,
} from '../../core/dto/pagination-query.dto';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import type { ResolvedAccessScope } from '../authorization/authorization.types';
import { ScopeResolverService } from '../authorization/scope-resolver.service';
import type {
  ExportHistoryQueryDto,
  ExportReportDto,
  ReportFilterQueryDto,
} from './dto/reports.dto';
import {
  buildCsvBuffer,
  buildPdfBuffer,
  buildXlsxBuffer,
  type ReportColumn,
} from './report-export.util';

const MAX_EXPORT_ROWS = 5000;

export interface ReportFilterCriteria {
  departmentId?: string;
  branchId?: string;
  academicYearId?: string;
  sectionId?: string;
  semesterId?: string;
  categoryId?: string;
  status?: SubmissionStatus;
  from?: string;
  to?: string;
  search?: string;
  sortOrder?: SortOrder;
}

const REPORT_METADATA: Record<
  ReportType,
  { title: string; slug: string; columns: readonly ReportColumn[] }
> = {
  [ReportType.DEPARTMENTS]: {
    title: 'Department Achievement Summary Report',
    slug: 'department-summary',
    columns: [
      { key: 'departmentCode', label: 'Dept Code', width: 12 },
      { key: 'departmentName', label: 'Department', width: 28 },
      { key: 'totalStudents', label: 'Active Students', width: 14 },
      { key: 'totalCoordinators', label: 'Coordinators', width: 12 },
      { key: 'totalSubmissions', label: 'Submissions', width: 12 },
      { key: 'pendingSubmissions', label: 'Pending', width: 10 },
      { key: 'approvedSubmissions', label: 'Approved', width: 10 },
      { key: 'rejectedSubmissions', label: 'Rejected', width: 10 },
      { key: 'changesRequestedSubmissions', label: 'Changes Req', width: 12 },
      { key: 'lateSubmissions', label: 'Late', width: 10 },
    ],
  },
  [ReportType.STUDENTS]: {
    title: 'Student Achievement Report',
    slug: 'student-achievements',
    columns: [
      { key: 'enrollmentNumber', label: 'Enrollment No', width: 16 },
      { key: 'studentName', label: 'Student Name', width: 24 },
      { key: 'departmentCode', label: 'Department', width: 12 },
      { key: 'branchCode', label: 'Branch', width: 12 },
      { key: 'sectionName', label: 'Section', width: 10 },
      { key: 'academicYear', label: 'Academic Year', width: 14 },
      { key: 'totalSubmissions', label: 'Submissions', width: 12 },
      { key: 'approvedCount', label: 'Approved', width: 10 },
      { key: 'pendingCount', label: 'Pending', width: 10 },
      { key: 'rejectedCount', label: 'Rejected', width: 10 },
      { key: 'totalApprovedPoints', label: 'Approved Pts', width: 12 },
    ],
  },
  [ReportType.SEMESTERS]: {
    title: 'Semester Compliance & Submissions Report',
    slug: 'semester-report',
    columns: [
      { key: 'semesterNumber', label: 'Sem #', width: 8 },
      { key: 'semesterName', label: 'Semester', width: 24 },
      { key: 'academicYear', label: 'Academic Year', width: 14 },
      { key: 'status', label: 'Status', width: 12 },
      { key: 'submissionDeadline', label: 'Deadline', width: 20 },
      { key: 'totalSubmissions', label: 'Submissions', width: 12 },
      { key: 'onTimeCount', label: 'On Time', width: 10 },
      { key: 'lateCount', label: 'Late', width: 10 },
      { key: 'approvedCount', label: 'Approved', width: 10 },
      { key: 'pendingCount', label: 'Pending', width: 10 },
      { key: 'rejectedCount', label: 'Rejected', width: 10 },
    ],
  },
  [ReportType.SECTIONS]: {
    title: 'Section Participation Report',
    slug: 'section-report',
    columns: [
      { key: 'departmentCode', label: 'Department', width: 12 },
      { key: 'branchCode', label: 'Branch', width: 12 },
      { key: 'academicYear', label: 'Academic Year', width: 14 },
      { key: 'sectionName', label: 'Section', width: 10 },
      { key: 'activeStudents', label: 'Active Students', width: 14 },
      { key: 'participatingStudents', label: 'Participating', width: 14 },
      { key: 'totalSubmissions', label: 'Submissions', width: 12 },
      { key: 'approvedCount', label: 'Approved', width: 10 },
      { key: 'pendingCount', label: 'Pending', width: 10 },
      { key: 'rejectedCount', label: 'Rejected', width: 10 },
    ],
  },
  [ReportType.CATEGORIES]: {
    title: 'Achievement Category Report',
    slug: 'category-report',
    columns: [
      { key: 'categoryCode', label: 'Code', width: 14 },
      { key: 'categoryName', label: 'Category', width: 26 },
      { key: 'maxPoints', label: 'Max Points', width: 12 },
      { key: 'totalSubmissions', label: 'Submissions', width: 12 },
      { key: 'approvedCount', label: 'Approved', width: 10 },
      { key: 'pendingCount', label: 'Pending', width: 10 },
      { key: 'rejectedCount', label: 'Rejected', width: 10 },
      { key: 'changesRequestedCount', label: 'Changes Req', width: 12 },
      { key: 'totalApprovedPoints', label: 'Total Points', width: 12 },
    ],
  },
  [ReportType.PENDING_SUBMISSIONS]: {
    title: 'Pending Submissions Queue Report',
    slug: 'pending-submissions',
    columns: [
      { key: 'enrollmentNumber', label: 'Enrollment No', width: 16 },
      { key: 'studentName', label: 'Student Name', width: 22 },
      { key: 'departmentCode', label: 'Dept', width: 10 },
      { key: 'branchCode', label: 'Branch', width: 10 },
      { key: 'sectionName', label: 'Sec', width: 8 },
      { key: 'eventName', label: 'Event', width: 26 },
      { key: 'categoryName', label: 'Category', width: 18 },
      { key: 'status', label: 'Status', width: 14 },
      { key: 'submittedAt', label: 'Submitted At', width: 20 },
      { key: 'ageDays', label: 'Age (Days)', width: 10 },
      { key: 'isLate', label: 'Late', width: 8 },
    ],
  },
  [ReportType.APPROVALS]: {
    title: 'Approval Decisions & Audit Report',
    slug: 'approval-decisions',
    columns: [
      { key: 'reviewedAt', label: 'Reviewed At', width: 20 },
      { key: 'decision', label: 'Decision', width: 16 },
      { key: 'reviewerName', label: 'Reviewer', width: 20 },
      { key: 'isAdminOverride', label: 'Override', width: 10 },
      { key: 'enrollmentNumber', label: 'Enrollment No', width: 16 },
      { key: 'studentName', label: 'Student', width: 22 },
      { key: 'departmentCode', label: 'Dept', width: 10 },
      { key: 'eventName', label: 'Event', width: 24 },
      { key: 'remarks', label: 'Remarks', width: 26 },
    ],
  },
  [ReportType.COORDINATOR_ACTIVITY]: {
    title: 'Coordinator Activity & Workload Report',
    slug: 'coordinator-activity',
    columns: [
      { key: 'coordinatorName', label: 'Coordinator', width: 22 },
      { key: 'coordinatorEmail', label: 'Email', width: 26 },
      { key: 'departmentCode', label: 'Department', width: 12 },
      { key: 'scopeSummary', label: 'Assigned Scope', width: 24 },
      { key: 'assignedStudents', label: 'Students', width: 10 },
      { key: 'pendingQueueCount', label: 'Pending Queue', width: 13 },
      { key: 'totalReviewsCompleted', label: 'Reviews Done', width: 13 },
      { key: 'approvedCount', label: 'Approved', width: 10 },
      { key: 'rejectedCount', label: 'Rejected', width: 10 },
      { key: 'changesRequestedCount', label: 'Changes Req', width: 12 },
    ],
  },
};

function isPendingStatus(status: string): boolean {
  return status === SubmissionStatus.SUBMITTED || status === SubmissionStatus.UNDER_REVIEW;
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopeResolver: ScopeResolverService,
    private readonly auditService: AuditService,
  ) {}

  async getDepartmentReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildDepartmentRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      departmentsCount: items.length,
      totalStudents: items.reduce((sum, r) => sum + r.totalStudents, 0),
      totalSubmissions: items.reduce((sum, r) => sum + r.totalSubmissions, 0),
      pendingSubmissions: items.reduce((sum, r) => sum + r.pendingSubmissions, 0),
      approvedSubmissions: items.reduce((sum, r) => sum + r.approvedSubmissions, 0),
    }));
  }

  async getStudentReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildStudentRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      studentsCount: items.length,
      totalSubmissions: items.reduce((sum, r) => sum + r.totalSubmissions, 0),
      approvedCount: items.reduce((sum, r) => sum + r.approvedCount, 0),
      totalApprovedPoints: items.reduce((sum, r) => sum + r.totalApprovedPoints, 0),
    }));
  }

  async getSemesterReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildSemesterRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      semestersCount: items.length,
      totalSubmissions: items.reduce((sum, r) => sum + r.totalSubmissions, 0),
      lateCount: items.reduce((sum, r) => sum + r.lateCount, 0),
      approvedCount: items.reduce((sum, r) => sum + r.approvedCount, 0),
    }));
  }

  async getSectionReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildSectionRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      sectionsCount: items.length,
      activeStudents: items.reduce((sum, r) => sum + r.activeStudents, 0),
      participatingStudents: items.reduce((sum, r) => sum + r.participatingStudents, 0),
      totalSubmissions: items.reduce((sum, r) => sum + r.totalSubmissions, 0),
    }));
  }

  async getCategoryReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildCategoryRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      categoriesCount: items.length,
      totalSubmissions: items.reduce((sum, r) => sum + r.totalSubmissions, 0),
      approvedCount: items.reduce((sum, r) => sum + r.approvedCount, 0),
      totalApprovedPoints: items.reduce((sum, r) => sum + r.totalApprovedPoints, 0),
    }));
  }

  async getPendingSubmissionsReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildPendingSubmissionRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      pendingCount: items.length,
      submittedCount: items.filter((r) => r.status === SubmissionStatus.SUBMITTED).length,
      underReviewCount: items.filter((r) => r.status === SubmissionStatus.UNDER_REVIEW).length,
      lateCount: items.filter((r) => r.isLate).length,
    }));
  }

  async getApprovalReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildApprovalRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      totalDecisions: items.length,
      approvedCount: items.filter((r) => r.decision === SubmissionStatus.APPROVED).length,
      rejectedCount: items.filter((r) => r.decision === SubmissionStatus.REJECTED).length,
      changesRequestedCount: items.filter((r) => r.decision === SubmissionStatus.CHANGES_REQUESTED)
        .length,
      overrideCount: items.filter((r) => r.isAdminOverride).length,
    }));
  }

  async getCoordinatorActivityReport(scope: ResolvedAccessScope, query: ReportFilterQueryDto) {
    const rows = await this.buildCoordinatorActivityRows(scope, query);
    return this.paginateAndSummarize(rows, query, (items) => ({
      coordinatorsCount: items.length,
      assignedStudents: items.reduce((sum, r) => sum + r.assignedStudents, 0),
      pendingQueueCount: items.reduce((sum, r) => sum + r.pendingQueueCount, 0),
      totalReviewsCompleted: items.reduce((sum, r) => sum + r.totalReviewsCompleted, 0),
    }));
  }

  async getExportHistory(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    query: ExportHistoryQueryDto,
  ) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const where: Prisma.ExportLogWhereInput = {
      institutionId: actor.institutionId,
      ...(scope.isGlobalRead ? {} : { exportedBy: actor.userId }),
      ...(query.reportType ? { reportType: query.reportType } : {}),
      ...(query.format ? { format: query.format } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.exportLog.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: sortOrder },
        include: {
          exportedByUser: {
            select: { id: true, fullName: true, email: true },
          },
        },
      }),
      this.prisma.exportLog.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async exportReport(
    actor: AuthenticatedUser,
    scope: ResolvedAccessScope,
    dto: ExportReportDto,
    meta: RequestClientMeta,
  ): Promise<{
    buffer: Buffer;
    filename: string;
    mimeType: string;
    rowCount: number;
    reportJobId: string;
    exportLogId: string;
  }> {
    this.validateDateRange(dto);
    const metaDef = REPORT_METADATA[dto.reportType];
    const filtersJson = this.serializeFilters(dto);

    try {
      const allRows = await this.resolveReportRows(dto.reportType, scope, dto);
      const boundedRows = allRows.slice(0, MAX_EXPORT_ROWS) as Array<Record<string, unknown>>;
      const generatedAt = new Date();
      const subtitle = `Generated ${generatedAt.toISOString()} | Scope: ${this.describeScope(scope)} | Rows: ${boundedRows.length}`;

      let buffer: Buffer;
      let mimeType: string;
      let ext: string;

      if (dto.format === ReportFormat.CSV) {
        buffer = buildCsvBuffer(metaDef.columns, boundedRows);
        mimeType = 'text/csv; charset=utf-8';
        ext = 'csv';
      } else if (dto.format === ReportFormat.XLSX) {
        buffer = await buildXlsxBuffer(metaDef.title, subtitle, metaDef.columns, boundedRows);
        mimeType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        ext = 'xlsx';
      } else {
        buffer = buildPdfBuffer(metaDef.title, subtitle, metaDef.columns, boundedRows);
        mimeType = 'application/pdf';
        ext = 'pdf';
      }

      const dateSlug = generatedAt.toISOString().slice(0, 10);
      const filename = `${metaDef.slug}-${dateSlug}.${ext}`;

      const { reportJobId, exportLogId } = await this.prisma.$transaction(async (tx) => {
        const job = await tx.reportJob.create({
          data: {
            institutionId: actor.institutionId,
            requestedBy: actor.userId,
            reportType: dto.reportType,
            format: dto.format,
            filtersJson,
            status: ReportJobStatus.COMPLETED,
            completedAt: generatedAt,
          },
          select: { id: true },
        });

        const exportLog = await tx.exportLog.create({
          data: {
            institutionId: actor.institutionId,
            exportedBy: actor.userId,
            reportType: dto.reportType,
            format: dto.format,
            rowCount: boundedRows.length,
            filtersJson,
            ipAddress: meta.ipAddress ?? null,
          },
          select: { id: true },
        });

        await this.auditService.record(
          {
            institutionId: actor.institutionId,
            actorId: actor.userId,
            action: 'REPORT_EXPORTED',
            entityType: 'ExportLog',
            entityId: exportLog.id,
            afterState: {
              reportJobId: job.id,
              reportType: dto.reportType,
              format: dto.format,
              rowCount: boundedRows.length,
            },
            ...meta,
          },
          tx,
        );

        return { reportJobId: job.id, exportLogId: exportLog.id };
      });

      return {
        buffer,
        filename,
        mimeType,
        rowCount: boundedRows.length,
        reportJobId,
        exportLogId,
      };
    } catch (error) {
      const errMsg = error instanceof Error ? error.message.slice(0, 480) : 'Report export failed';
      await this.prisma.reportJob
        .create({
          data: {
            institutionId: actor.institutionId,
            requestedBy: actor.userId,
            reportType: dto.reportType,
            format: dto.format,
            filtersJson,
            status: ReportJobStatus.FAILED,
            errorMessage: errMsg,
            completedAt: new Date(),
          },
        })
        .catch(() => undefined);
      throw error;
    }
  }

  private async resolveReportRows(
    type: ReportType,
    scope: ResolvedAccessScope,
    filters: ReportFilterCriteria,
  ) {
    switch (type) {
      case ReportType.DEPARTMENTS:
        return this.buildDepartmentRows(scope, filters);
      case ReportType.STUDENTS:
        return this.buildStudentRows(scope, filters);
      case ReportType.SEMESTERS:
        return this.buildSemesterRows(scope, filters);
      case ReportType.SECTIONS:
        return this.buildSectionRows(scope, filters);
      case ReportType.CATEGORIES:
        return this.buildCategoryRows(scope, filters);
      case ReportType.PENDING_SUBMISSIONS:
        return this.buildPendingSubmissionRows(scope, filters);
      case ReportType.APPROVALS:
        return this.buildApprovalRows(scope, filters);
      case ReportType.COORDINATOR_ACTIVITY:
        return this.buildCoordinatorActivityRows(scope, filters);
    }
  }

  private validateDateRange(query: ReportFilterCriteria): { fromDate?: Date; toDate?: Date } {
    if (query.status === SubmissionStatus.DRAFT) {
      throw new BadRequestException('Draft submissions are private and excluded from institutional reports');
    }
    const fromDate = query.from ? new Date(query.from) : undefined;
    const toDate = query.to ? new Date(query.to) : undefined;
    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException('Filter "from" date must not be later than "to" date');
    }
    if (toDate && query.to && query.to.length <= 10) {
      // Include full end-of-day when YYYY-MM-DD date string is provided
      toDate.setUTCHours(23, 59, 59, 999);
    }
    return { fromDate, toDate };
  }

  private buildEnrollmentQueryFilter(
    scope: ResolvedAccessScope,
    query: ReportFilterCriteria,
  ): Prisma.StudentEnrollmentWhereInput {
    const enrollmentScope = this.scopeResolver.buildEnrollmentWhereFilter(scope);
    const queryFilter: Prisma.StudentEnrollmentWhereInput = {
      deletedAt: null,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      ...(query.semesterId ? { semesterId: query.semesterId } : {}),
      ...(query.departmentId ? { branch: { program: { departmentId: query.departmentId } } } : {}),
    };
    return { AND: [enrollmentScope, queryFilter] };
  }

  private buildScopedSubmissionWhere(
    scope: ResolvedAccessScope,
    query: ReportFilterCriteria,
    overrideStatus?: Prisma.EnumSubmissionStatusFilter | SubmissionStatus,
  ): Prisma.AchievementSubmissionWhereInput {
    const { fromDate, toDate } = this.validateDateRange(query);
    const search = query.search?.trim();

    return {
      institutionId: scope.institutionId,
      deletedAt: null,
      status: overrideStatus ?? (query.status ? query.status : { not: SubmissionStatus.DRAFT }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.semesterId ? { semesterId: query.semesterId } : {}),
      ...(fromDate || toDate
        ? {
            achievementDate: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      enrollment: this.buildEnrollmentQueryFilter(scope, query),
      ...(search
        ? {
            OR: [
              { eventName: { contains: search, mode: 'insensitive' } },
              { organizerName: { contains: search, mode: 'insensitive' } },
              { student: { enrollmentNumber: { contains: search, mode: 'insensitive' } } },
              { student: { user: { fullName: { contains: search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
  }

  private getAllowedDepartmentIds(scope: ResolvedAccessScope): string[] | undefined {
    if (scope.isGlobalRead) {
      return undefined;
    }
    const ids = new Set<string>([
      ...scope.hodDepartmentIds,
      ...scope.coordinatorAssignments.map((a) => a.departmentId),
    ]);
    return Array.from(ids);
  }

  private async buildDepartmentRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    this.validateDateRange(query);
    const allowedDeptIds = this.getAllowedDepartmentIds(scope);
    const search = query.search?.trim().toLowerCase();

    const deptWhere: Prisma.DepartmentWhereInput = {
      institutionId: scope.institutionId,
      deletedAt: null,
      ...(query.departmentId
        ? { id: query.departmentId }
        : allowedDeptIds
          ? { id: { in: allowedDeptIds } }
          : {}),
    };

    const [departments, activeEnrollments, coordinatorAssignments, submissions] = await Promise.all([
      this.prisma.department.findMany({
        where: deptWhere,
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.studentEnrollment.findMany({
        where: {
          AND: [
            this.buildEnrollmentQueryFilter(scope, query),
            { status: EnrollmentStatus.ACTIVE },
          ],
        },
        select: {
          studentId: true,
          branch: { select: { program: { select: { departmentId: true } } } },
        },
      }),
      this.prisma.coordinatorAssignment.findMany({
        where: {
          institutionId: scope.institutionId,
          deletedAt: null,
          isActive: true,
          ...(query.departmentId
            ? { departmentId: query.departmentId }
            : allowedDeptIds
              ? { departmentId: { in: allowedDeptIds } }
              : {}),
        },
        select: { departmentId: true, coordinatorUserId: true },
      }),
      this.prisma.achievementSubmission.findMany({
        where: this.buildScopedSubmissionWhere(scope, query),
        select: {
          status: true,
          isLate: true,
          enrollment: { select: { branch: { select: { program: { select: { departmentId: true } } } } } },
        },
      }),
    ]);

    const studentsByDept = new Map<string, Set<string>>();
    for (const enr of activeEnrollments) {
      const deptId = enr.branch.program.departmentId;
      const set = studentsByDept.get(deptId) ?? new Set<string>();
      set.add(enr.studentId);
      studentsByDept.set(deptId, set);
    }

    const coordsByDept = new Map<string, Set<string>>();
    for (const a of coordinatorAssignments) {
      const set = coordsByDept.get(a.departmentId) ?? new Set<string>();
      set.add(a.coordinatorUserId);
      coordsByDept.set(a.departmentId, set);
    }

    const subStatsByDept = new Map<
      string,
      { total: number; pending: number; approved: number; rejected: number; changes: number; late: number }
    >();
    for (const sub of submissions) {
      const deptId = sub.enrollment.branch.program.departmentId;
      const stats = subStatsByDept.get(deptId) ?? {
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        changes: 0,
        late: 0,
      };
      stats.total += 1;
      if (isPendingStatus(sub.status)) stats.pending += 1;
      if (sub.status === SubmissionStatus.APPROVED) stats.approved += 1;
      if (sub.status === SubmissionStatus.REJECTED) stats.rejected += 1;
      if (sub.status === SubmissionStatus.CHANGES_REQUESTED) stats.changes += 1;
      if (sub.isLate) stats.late += 1;
      subStatsByDept.set(deptId, stats);
    }

    return departments
      .filter((d) => !search || d.code.toLowerCase().includes(search) || d.name.toLowerCase().includes(search))
      .map((dept) => {
        const stats = subStatsByDept.get(dept.id) ?? {
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          changes: 0,
          late: 0,
        };
        return {
          departmentId: dept.id,
          departmentCode: dept.code,
          departmentName: dept.name,
          totalStudents: studentsByDept.get(dept.id)?.size ?? 0,
          totalCoordinators: coordsByDept.get(dept.id)?.size ?? 0,
          totalSubmissions: stats.total,
          pendingSubmissions: stats.pending,
          approvedSubmissions: stats.approved,
          rejectedSubmissions: stats.rejected,
          changesRequestedSubmissions: stats.changes,
          lateSubmissions: stats.late,
        };
      });
  }

  private async buildStudentRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    this.validateDateRange(query);
    const search = query.search?.trim().toLowerCase();

    const [enrollments, submissions] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: {
          AND: [
            this.buildEnrollmentQueryFilter(scope, query),
            { status: EnrollmentStatus.ACTIVE },
          ],
        },
        select: {
          studentId: true,
          student: {
            select: {
              enrollmentNumber: true,
              user: { select: { fullName: true, email: true } },
            },
          },
          branch: {
            select: {
              code: true,
              program: { select: { department: { select: { code: true } } } },
            },
          },
          section: { select: { name: true } },
          academicYear: { select: { label: true } },
        },
        orderBy: { student: { enrollmentNumber: 'asc' } },
      }),
      this.prisma.achievementSubmission.findMany({
        where: this.buildScopedSubmissionWhere(scope, query),
        select: {
          studentId: true,
          status: true,
          category: { select: { maxPoints: true } },
        },
      }),
    ]);

    const statsByStudent = new Map<
      string,
      { total: number; approved: number; pending: number; rejected: number; points: number }
    >();
    for (const sub of submissions) {
      const s = statsByStudent.get(sub.studentId) ?? {
        total: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
        points: 0,
      };
      s.total += 1;
      if (sub.status === SubmissionStatus.APPROVED) {
        s.approved += 1;
        s.points += sub.category?.maxPoints ?? 0;
      }
      if (isPendingStatus(sub.status)) s.pending += 1;
      if (sub.status === SubmissionStatus.REJECTED) s.rejected += 1;
      statsByStudent.set(sub.studentId, s);
    }

    const seen = new Set<string>();
    const rows = [];
    for (const enr of enrollments) {
      if (seen.has(enr.studentId)) continue;
      seen.add(enr.studentId);

      const enrNum = enr.student.enrollmentNumber;
      const name = enr.student.user.fullName;
      const email = enr.student.user.email;
      if (
        search &&
        !enrNum.toLowerCase().includes(search) &&
        !name.toLowerCase().includes(search) &&
        !email.toLowerCase().includes(search)
      ) {
        continue;
      }

      const st = statsByStudent.get(enr.studentId) ?? {
        total: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
        points: 0,
      };
      rows.push({
        studentId: enr.studentId,
        enrollmentNumber: enrNum,
        studentName: name,
        email,
        departmentCode: enr.branch.program.department.code,
        branchCode: enr.branch.code,
        sectionName: enr.section.name,
        academicYear: enr.academicYear.label,
        totalSubmissions: st.total,
        approvedCount: st.approved,
        pendingCount: st.pending,
        rejectedCount: st.rejected,
        totalApprovedPoints: st.points,
      });
    }
    return rows;
  }

  private async buildSemesterRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    this.validateDateRange(query);
    const search = query.search?.trim().toLowerCase();

    const [semesters, submissions] = await Promise.all([
      this.prisma.semester.findMany({
        where: {
          institutionId: scope.institutionId,
          deletedAt: null,
          ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
          ...(query.semesterId ? { id: query.semesterId } : {}),
        },
        select: {
          id: true,
          number: true,
          name: true,
          status: true,
          submissionDeadline: true,
          academicYear: { select: { label: true } },
        },
        orderBy: [{ academicYear: { startDate: 'desc' } }, { number: 'asc' }],
      }),
      this.prisma.achievementSubmission.findMany({
        where: this.buildScopedSubmissionWhere(scope, query),
        select: { semesterId: true, status: true, isLate: true },
      }),
    ]);

    const bySem = new Map<
      string,
      { total: number; onTime: number; late: number; approved: number; pending: number; rejected: number }
    >();
    for (const sub of submissions) {
      const s = bySem.get(sub.semesterId) ?? {
        total: 0,
        onTime: 0,
        late: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
      };
      s.total += 1;
      if (sub.isLate) s.late += 1;
      else s.onTime += 1;
      if (sub.status === SubmissionStatus.APPROVED) s.approved += 1;
      if (isPendingStatus(sub.status)) s.pending += 1;
      if (sub.status === SubmissionStatus.REJECTED) s.rejected += 1;
      bySem.set(sub.semesterId, s);
    }

    return semesters
      .filter(
        (sem) =>
          !search ||
          sem.name.toLowerCase().includes(search) ||
          sem.academicYear.label.toLowerCase().includes(search),
      )
      .map((sem) => {
        const s = bySem.get(sem.id) ?? {
          total: 0,
          onTime: 0,
          late: 0,
          approved: 0,
          pending: 0,
          rejected: 0,
        };
        return {
          semesterId: sem.id,
          semesterNumber: sem.number,
          semesterName: sem.name,
          academicYear: sem.academicYear.label,
          status: sem.status,
          submissionDeadline: sem.submissionDeadline ? sem.submissionDeadline.toISOString() : 'Not Set',
          totalSubmissions: s.total,
          onTimeCount: s.onTime,
          lateCount: s.late,
          approvedCount: s.approved,
          pendingCount: s.pending,
          rejectedCount: s.rejected,
        };
      });
  }

  private async buildSectionRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    this.validateDateRange(query);
    const search = query.search?.trim().toLowerCase();

    const [enrollments, submissions] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: {
          AND: [
            this.buildEnrollmentQueryFilter(scope, query),
            { status: EnrollmentStatus.ACTIVE },
          ],
        },
        select: {
          studentId: true,
          sectionId: true,
          section: { select: { name: true } },
          branch: {
            select: {
              code: true,
              program: { select: { department: { select: { code: true } } } },
            },
          },
          academicYear: { select: { label: true } },
        },
      }),
      this.prisma.achievementSubmission.findMany({
        where: this.buildScopedSubmissionWhere(scope, query),
        select: {
          studentId: true,
          status: true,
          enrollment: {
            select: {
              sectionId: true,
              section: { select: { name: true } },
              branch: {
                select: {
                  code: true,
                  program: { select: { department: { select: { code: true } } } },
                },
              },
              academicYear: { select: { label: true } },
            },
          },
        },
      }),
    ]);

    const sectionMap = new Map<
      string,
      {
        sectionId: string;
        departmentCode: string;
        branchCode: string;
        academicYear: string;
        sectionName: string;
        studentIds: Set<string>;
        participatingIds: Set<string>;
        totalSubmissions: number;
        approvedCount: number;
        pendingCount: number;
        rejectedCount: number;
      }
    >();

    for (const enr of enrollments) {
      const existing = sectionMap.get(enr.sectionId) ?? {
        sectionId: enr.sectionId,
        departmentCode: enr.branch.program.department.code,
        branchCode: enr.branch.code,
        academicYear: enr.academicYear.label,
        sectionName: enr.section.name,
        studentIds: new Set<string>(),
        participatingIds: new Set<string>(),
        totalSubmissions: 0,
        approvedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
      };
      existing.studentIds.add(enr.studentId);
      sectionMap.set(enr.sectionId, existing);
    }

    for (const sub of submissions) {
      const enr = sub.enrollment;
      const existing = sectionMap.get(enr.sectionId) ?? {
        sectionId: enr.sectionId,
        departmentCode: enr.branch.program.department.code,
        branchCode: enr.branch.code,
        academicYear: enr.academicYear.label,
        sectionName: enr.section.name,
        studentIds: new Set<string>(),
        participatingIds: new Set<string>(),
        totalSubmissions: 0,
        approvedCount: 0,
        pendingCount: 0,
        rejectedCount: 0,
      };
      existing.participatingIds.add(sub.studentId);
      existing.totalSubmissions += 1;
      if (sub.status === SubmissionStatus.APPROVED) existing.approvedCount += 1;
      if (isPendingStatus(sub.status)) existing.pendingCount += 1;
      if (sub.status === SubmissionStatus.REJECTED) existing.rejectedCount += 1;
      sectionMap.set(enr.sectionId, existing);
    }

    return Array.from(sectionMap.values())
      .filter(
        (s) =>
          !search ||
          s.departmentCode.toLowerCase().includes(search) ||
          s.branchCode.toLowerCase().includes(search) ||
          s.sectionName.toLowerCase().includes(search),
      )
      .map((s) => ({
        sectionId: s.sectionId,
        departmentCode: s.departmentCode,
        branchCode: s.branchCode,
        academicYear: s.academicYear,
        sectionName: s.sectionName,
        activeStudents: s.studentIds.size,
        participatingStudents: s.participatingIds.size,
        totalSubmissions: s.totalSubmissions,
        approvedCount: s.approvedCount,
        pendingCount: s.pendingCount,
        rejectedCount: s.rejectedCount,
      }));
  }

  private async buildCategoryRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    this.validateDateRange(query);
    const search = query.search?.trim().toLowerCase();

    const [categories, submissions] = await Promise.all([
      this.prisma.achievementCategory.findMany({
        where: {
          institutionId: scope.institutionId,
          deletedAt: null,
          ...(query.categoryId ? { id: query.categoryId } : {}),
        },
        select: { id: true, code: true, name: true, maxPoints: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.achievementSubmission.findMany({
        where: this.buildScopedSubmissionWhere(scope, query),
        select: { categoryId: true, status: true },
      }),
    ]);

    const categoryMaxPoints = new Map(categories.map((c) => [c.id, c.maxPoints ?? 0]));
    const byCat = new Map<
      string,
      { total: number; approved: number; pending: number; rejected: number; changes: number; points: number }
    >();
    for (const sub of submissions) {
      const s = byCat.get(sub.categoryId) ?? {
        total: 0,
        approved: 0,
        pending: 0,
        rejected: 0,
        changes: 0,
        points: 0,
      };
      s.total += 1;
      if (sub.status === SubmissionStatus.APPROVED) {
        s.approved += 1;
        s.points += categoryMaxPoints.get(sub.categoryId) ?? 0;
      }
      if (isPendingStatus(sub.status)) s.pending += 1;
      if (sub.status === SubmissionStatus.REJECTED) s.rejected += 1;
      if (sub.status === SubmissionStatus.CHANGES_REQUESTED) s.changes += 1;
      byCat.set(sub.categoryId, s);
    }

    return categories
      .filter((c) => !search || c.code.toLowerCase().includes(search) || c.name.toLowerCase().includes(search))
      .map((cat) => {
        const s = byCat.get(cat.id) ?? {
          total: 0,
          approved: 0,
          pending: 0,
          rejected: 0,
          changes: 0,
          points: 0,
        };
        return {
          categoryId: cat.id,
          categoryCode: cat.code,
          categoryName: cat.name,
          maxPoints: cat.maxPoints ?? 0,
          totalSubmissions: s.total,
          approvedCount: s.approved,
          pendingCount: s.pending,
          rejectedCount: s.rejected,
          changesRequestedCount: s.changes,
          totalApprovedPoints: s.points,
        };
      });
  }

  private async buildPendingSubmissionRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    if (
      query.status &&
      query.status !== SubmissionStatus.SUBMITTED &&
      query.status !== SubmissionStatus.UNDER_REVIEW
    ) {
      throw new BadRequestException(
        'Pending submissions report supports only SUBMITTED or UNDER_REVIEW status filters',
      );
    }

    const pendingFilter: Prisma.EnumSubmissionStatusFilter | SubmissionStatus = query.status
      ? query.status
      : { in: [SubmissionStatus.SUBMITTED, SubmissionStatus.UNDER_REVIEW] };

    const items = await this.prisma.achievementSubmission.findMany({
      where: this.buildScopedSubmissionWhere(scope, query, pendingFilter),
      select: {
        id: true,
        eventName: true,
        status: true,
        submittedAt: true,
        createdAt: true,
        isLate: true,
        category: { select: { name: true } },
        student: {
          select: {
            enrollmentNumber: true,
            user: { select: { fullName: true } },
          },
        },
        enrollment: {
          select: {
            section: { select: { name: true } },
            branch: {
              select: {
                code: true,
                program: { select: { department: { select: { code: true } } } },
              },
            },
          },
        },
      },
      orderBy: { submittedAt: query.sortOrder ?? 'asc' },
    });

    const nowMs = Date.now();
    return items.map((sub) => {
      const refDate = sub.submittedAt ?? sub.createdAt;
      const ageDays = Math.max(0, Math.floor((nowMs - refDate.getTime()) / 86_400_000));
      return {
        submissionId: sub.id,
        enrollmentNumber: sub.student.enrollmentNumber,
        studentName: sub.student.user.fullName,
        departmentCode: sub.enrollment.branch.program.department.code,
        branchCode: sub.enrollment.branch.code,
        sectionName: sub.enrollment.section.name,
        eventName: sub.eventName,
        categoryName: sub.category.name,
        status: sub.status,
        submittedAt: refDate.toISOString(),
        ageDays,
        isLate: sub.isLate,
      };
    });
  }

  private async buildApprovalRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    const submissionWhere = this.buildScopedSubmissionWhere(scope, query);
    const reviews = await this.prisma.achievementReview.findMany({
      where: {
        submission: submissionWhere,
      },
      select: {
        id: true,
        submissionId: true,
        previousStatus: true,
        newStatus: true,
        remarks: true,
        isAdminOverride: true,
        overrideReason: true,
        reviewedAt: true,
        reviewer: { select: { fullName: true, email: true } },
        submission: {
          select: {
            eventName: true,
            category: { select: { name: true } },
            student: {
              select: {
                enrollmentNumber: true,
                user: { select: { fullName: true } },
              },
            },
            enrollment: {
              select: {
                section: { select: { name: true } },
                branch: {
                  select: {
                    code: true,
                    program: { select: { department: { select: { code: true } } } },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { reviewedAt: query.sortOrder ?? 'desc' },
    });

    return reviews.map((rev) => ({
      reviewId: rev.id,
      submissionId: rev.submissionId,
      reviewedAt: rev.reviewedAt.toISOString(),
      previousStatus: rev.previousStatus,
      decision: rev.newStatus,
      reviewerName: rev.reviewer.fullName,
      reviewerEmail: rev.reviewer.email,
      isAdminOverride: rev.isAdminOverride,
      overrideReason: rev.overrideReason ?? '',
      enrollmentNumber: rev.submission.student.enrollmentNumber,
      studentName: rev.submission.student.user.fullName,
      departmentCode: rev.submission.enrollment.branch.program.department.code,
      branchCode: rev.submission.enrollment.branch.code,
      sectionName: rev.submission.enrollment.section.name,
      eventName: rev.submission.eventName,
      categoryName: rev.submission.category.name,
      remarks: rev.remarks ?? '',
    }));
  }

  private async buildCoordinatorActivityRows(scope: ResolvedAccessScope, query: ReportFilterCriteria) {
    this.validateDateRange(query);
    const search = query.search?.trim().toLowerCase();
    const isCoordOnly =
      !scope.isGlobalRead &&
      !scope.hodDepartmentIds.length &&
      scope.roles.includes(RoleCode.DEPARTMENT_COORDINATOR);

    const assignments = await this.prisma.coordinatorAssignment.findMany({
      where: {
        institutionId: scope.institutionId,
        deletedAt: null,
        isActive: true,
        ...(query.departmentId
          ? { departmentId: query.departmentId }
          : !scope.isGlobalRead && scope.hodDepartmentIds.length > 0
            ? { departmentId: { in: scope.hodDepartmentIds } }
            : {}),
        ...(isCoordOnly ? { coordinatorUserId: scope.userId } : {}),
        ...(query.branchId ? { branchId: query.branchId } : {}),
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.sectionId ? { sectionId: query.sectionId } : {}),
      },
      select: {
        id: true,
        coordinatorUserId: true,
        departmentId: true,
        branchId: true,
        academicYearId: true,
        sectionId: true,
        coordinator: { select: { fullName: true, email: true } },
        department: { select: { code: true } },
        branch: { select: { code: true } },
        academicYear: { select: { label: true } },
        section: { select: { name: true } },
      },
    });

    if (assignments.length === 0) {
      return [];
    }

    const reviewerIds = Array.from(new Set(assignments.map((a) => a.coordinatorUserId)));
    const { fromDate, toDate } = this.validateDateRange(query);

    const [reviewsByReviewer, activeEnrollments, pendingSubmissions] = await Promise.all([
      this.prisma.achievementReview.groupBy({
        by: ['reviewerId', 'newStatus'],
        where: {
          reviewerId: { in: reviewerIds },
          submission: { institutionId: scope.institutionId, deletedAt: null },
          ...(fromDate || toDate
            ? {
                reviewedAt: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        _count: { id: true },
      }),
      this.prisma.studentEnrollment.findMany({
        where: {
          AND: [
            this.buildEnrollmentQueryFilter(scope, query),
            { status: EnrollmentStatus.ACTIVE },
          ],
        },
        select: {
          studentId: true,
          branchId: true,
          academicYearId: true,
          sectionId: true,
          branch: { select: { program: { select: { departmentId: true } } } },
        },
      }),
      this.prisma.achievementSubmission.findMany({
        where: this.buildScopedSubmissionWhere(scope, query, {
          in: [SubmissionStatus.SUBMITTED, SubmissionStatus.UNDER_REVIEW],
        }),
        select: {
          enrollment: {
            select: {
              branchId: true,
              academicYearId: true,
              sectionId: true,
              branch: { select: { program: { select: { departmentId: true } } } },
            },
          },
        },
      }),
    ]);

    const reviewStats = new Map<
      string,
      { total: number; approved: number; rejected: number; changes: number }
    >();
    for (const r of reviewsByReviewer) {
      const entry = reviewStats.get(r.reviewerId) ?? {
        total: 0,
        approved: 0,
        rejected: 0,
        changes: 0,
      };
      entry.total += r._count.id;
      if (r.newStatus === SubmissionStatus.APPROVED) entry.approved += r._count.id;
      if (r.newStatus === SubmissionStatus.REJECTED) entry.rejected += r._count.id;
      if (r.newStatus === SubmissionStatus.CHANGES_REQUESTED) entry.changes += r._count.id;
      reviewStats.set(r.reviewerId, entry);
    }

    const matchesRule = (
      a: (typeof assignments)[number],
      coords: { departmentId: string; branchId: string; academicYearId: string; sectionId: string },
    ) =>
      a.departmentId === coords.departmentId &&
      (!a.branchId || a.branchId === coords.branchId) &&
      (!a.academicYearId || a.academicYearId === coords.academicYearId) &&
      (!a.sectionId || a.sectionId === coords.sectionId);

    const byCoord = new Map<
      string,
      {
        coordinatorUserId: string;
        coordinatorName: string;
        coordinatorEmail: string;
        departments: Set<string>;
        scopeLabels: string[];
        rules: Array<(typeof assignments)[number]>;
      }
    >();

    for (const a of assignments) {
      const group = byCoord.get(a.coordinatorUserId) ?? {
        coordinatorUserId: a.coordinatorUserId,
        coordinatorName: a.coordinator.fullName,
        coordinatorEmail: a.coordinator.email,
        departments: new Set<string>(),
        scopeLabels: [],
        rules: [],
      };
      group.departments.add(a.department.code);
      const parts = [
        a.department.code,
        a.branch?.code ?? 'All Branches',
        a.academicYear?.label ?? 'All Years',
        a.section ? `Sec ${a.section.name}` : 'All Sec',
      ];
      group.scopeLabels.push(parts.join(' / '));
      group.rules.push(a);
      byCoord.set(a.coordinatorUserId, group);
    }

    return Array.from(byCoord.values())
      .filter(
        (c) =>
          !search ||
          c.coordinatorName.toLowerCase().includes(search) ||
          c.coordinatorEmail.toLowerCase().includes(search),
      )
      .map((c) => {
        const studentIds = new Set<string>();
        for (const enr of activeEnrollments) {
          const coords = {
            departmentId: enr.branch.program.departmentId,
            branchId: enr.branchId,
            academicYearId: enr.academicYearId,
            sectionId: enr.sectionId,
          };
          if (c.rules.some((rule) => matchesRule(rule, coords))) {
            studentIds.add(enr.studentId);
          }
        }

        let pendingQueueCount = 0;
        for (const sub of pendingSubmissions) {
          const coords = {
            departmentId: sub.enrollment.branch.program.departmentId,
            branchId: sub.enrollment.branchId,
            academicYearId: sub.enrollment.academicYearId,
            sectionId: sub.enrollment.sectionId,
          };
          if (c.rules.some((rule) => matchesRule(rule, coords))) {
            pendingQueueCount += 1;
          }
        }

        const rev = reviewStats.get(c.coordinatorUserId) ?? {
          total: 0,
          approved: 0,
          rejected: 0,
          changes: 0,
        };

        return {
          coordinatorUserId: c.coordinatorUserId,
          coordinatorName: c.coordinatorName,
          coordinatorEmail: c.coordinatorEmail,
          departmentCode: Array.from(c.departments).join(', '),
          scopeSummary: c.scopeLabels.join('; '),
          assignedStudents: studentIds.size,
          pendingQueueCount,
          totalReviewsCompleted: rev.total,
          approvedCount: rev.approved,
          rejectedCount: rev.rejected,
          changesRequestedCount: rev.changes,
        };
      });
  }

  private paginateAndSummarize<T>(
    rows: T[],
    query: ReportFilterQueryDto,
    summarize: (allRows: T[]) => Record<string, number>,
  ) {
    const { skip, take, page, limit } = getPaginationParams(query);
    const items = rows.slice(skip, skip + take);
    return {
      items,
      meta: buildPaginationMeta(page, limit, rows.length),
      summary: summarize(rows),
    };
  }

  private serializeFilters(dto: ExportReportDto): Prisma.InputJsonValue {
    return {
      ...(dto.departmentId ? { departmentId: dto.departmentId } : {}),
      ...(dto.branchId ? { branchId: dto.branchId } : {}),
      ...(dto.academicYearId ? { academicYearId: dto.academicYearId } : {}),
      ...(dto.sectionId ? { sectionId: dto.sectionId } : {}),
      ...(dto.semesterId ? { semesterId: dto.semesterId } : {}),
      ...(dto.categoryId ? { categoryId: dto.categoryId } : {}),
      ...(dto.status ? { status: dto.status } : {}),
      ...(dto.from ? { from: dto.from } : {}),
      ...(dto.to ? { to: dto.to } : {}),
      ...(dto.search ? { search: dto.search } : {}),
    };
  }

  private describeScope(scope: ResolvedAccessScope): string {
    if (scope.isGlobalRead) {
      return 'Institution-Wide';
    }
    if (scope.hodDepartmentIds.length > 0) {
      return `HOD Department Scope (${scope.hodDepartmentIds.length})`;
    }
    if (scope.coordinatorAssignments.length > 0) {
      return `Coordinator Assignment Scope (${scope.coordinatorAssignments.length})`;
    }
    return `Restricted (${NotificationPriority.NORMAL})`;
  }
}
