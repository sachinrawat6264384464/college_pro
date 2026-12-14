import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { RoleCode, SemesterStatus } from '@cms/shared';
import type { AuthenticatedUser } from '../../core/auth/auth-context.interface';
import {
  buildPaginationMeta,
  getPaginationParams,
} from '../../core/dto/pagination-query.dto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { RequestClientMeta } from '../auth/auth.types';
import {
  AcademicListQueryDto,
  AssignHodDto,
  BranchQueryDto,
  CreateAcademicYearDto,
  CreateBranchDto,
  CreateCampusDto,
  CreateDepartmentDto,
  CreateProgramDto,
  CreateSectionDto,
  CreateSemesterDto,
  DepartmentQueryDto,
  ProgramQueryDto,
  SectionQueryDto,
  SemesterQueryDto,
  UpdateAcademicYearDto,
  UpdateBranchDto,
  UpdateCampusDto,
  UpdateDepartmentDto,
  UpdateProgramDto,
  UpdateSectionDto,
  UpdateSemesterPolicyDto,
} from './dto/academic.dto';

@Injectable()
export class AcademicService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  // ============================================================================
  // CAMPUSES
  // ============================================================================

  async listCampuses(institutionId: string, query: AcademicListQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.CampusWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.campus.findMany({ where, skip, take, orderBy: { createdAt: sortOrder } }),
      this.prisma.campus.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createCampus(actor: AuthenticatedUser, dto: CreateCampusDto, meta: RequestClientMeta) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.campus.findFirst({
      where: { institutionId: actor.institutionId, code },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Campus code "${code}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const campus = await tx.campus.create({
        data: {
          institutionId: actor.institutionId,
          code,
          name: dto.name.trim(),
          address: dto.address?.trim() ?? null,
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'CAMPUS_CREATED',
          entityType: 'Campus',
          entityId: campus.id,
          afterState: { code: campus.code, name: campus.name },
          ...meta,
        },
        tx,
      );
      return campus;
    });
  }

  async updateCampus(
    actor: AuthenticatedUser,
    campusId: string,
    dto: UpdateCampusDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.campus.findFirst({
      where: { id: campusId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Campus not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.campus.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.address !== undefined ? { address: dto.address ? dto.address.trim() : null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'CAMPUS_UPDATED',
          entityType: 'Campus',
          entityId: existing.id,
          beforeState: { name: existing.name, address: existing.address, isActive: existing.isActive },
          afterState: { name: updated.name, address: updated.address, isActive: updated.isActive },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  async archiveCampus(actor: AuthenticatedUser, campusId: string, meta: RequestClientMeta) {
    const existing = await this.prisma.campus.findFirst({
      where: { id: campusId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Campus not found');
    }

    const activeDepartments = await this.prisma.department.count({
      where: { campusId: existing.id, institutionId: actor.institutionId, deletedAt: null },
    });
    if (activeDepartments > 0) {
      throw new ConflictException(
        'Cannot archive campus with active departments; archive dependent departments first',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.campus.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'CAMPUS_ARCHIVED',
          entityType: 'Campus',
          entityId: existing.id,
          beforeState: { isActive: existing.isActive, deletedAt: null },
          afterState: { isActive: false, deletedAt: now },
          ...meta,
        },
        tx,
      );
      return { message: 'Campus archived successfully', id: existing.id };
    });
  }

  // ============================================================================
  // DEPARTMENTS & HOD ASSIGNMENT
  // ============================================================================

  async listDepartments(institutionId: string, query: DepartmentQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.DepartmentWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.campusId ? { campusId: query.campusId } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.department.findMany({
        where,
        skip,
        take,
        orderBy: { name: sortOrder },
        include: {
          campus: { select: { id: true, code: true, name: true } },
          hod: { select: { id: true, fullName: true, email: true } },
        },
      }),
      this.prisma.department.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async getDepartmentById(institutionId: string, departmentId: string) {
    const dept = await this.prisma.department.findFirst({
      where: { id: departmentId, institutionId, deletedAt: null },
      include: {
        campus: { select: { id: true, code: true, name: true } },
        hod: { select: { id: true, fullName: true, email: true } },
        programs: {
          where: { deletedAt: null },
          select: { id: true, code: true, name: true, durationYears: true, isActive: true },
        },
      },
    });
    if (!dept) {
      throw new NotFoundException('Department not found');
    }
    return dept;
  }

  async getDepartmentStatistics(institutionId: string, departmentId: string) {
    const dept = await this.prisma.department.findFirst({
      where: { id: departmentId, institutionId, deletedAt: null },
      select: { id: true, code: true, name: true },
    });
    if (!dept) {
      throw new NotFoundException('Department not found');
    }

    const [programsCount, branchesCount, activeCoordinatorsCount, facultyCount, activeEnrollmentsCount] =
      await Promise.all([
        this.prisma.program.count({
          where: { institutionId, departmentId, deletedAt: null, isActive: true },
        }),
        this.prisma.branch.count({
          where: { institutionId, deletedAt: null, isActive: true, program: { departmentId } },
        }),
        this.prisma.coordinatorAssignment.count({
          where: { institutionId, departmentId, deletedAt: null, isActive: true },
        }),
        this.prisma.facultyProfile.count({
          where: { institutionId, departmentId, deletedAt: null, isActive: true },
        }),
        this.prisma.studentEnrollment.count({
          where: {
            deletedAt: null,
            status: 'ACTIVE',
            branch: { program: { departmentId } },
            student: { institutionId, deletedAt: null },
          },
        }),
      ]);

    return {
      department: dept,
      metrics: {
        programsCount,
        branchesCount,
        activeCoordinatorsCount,
        facultyCount,
        activeEnrollmentsCount,
      },
    };
  }

  async createDepartment(
    actor: AuthenticatedUser,
    dto: CreateDepartmentDto,
    meta: RequestClientMeta,
  ) {
    const campus = await this.prisma.campus.findFirst({
      where: { id: dto.campusId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!campus) {
      throw new NotFoundException('Campus not found in institution');
    }

    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.department.findFirst({
      where: { institutionId: actor.institutionId, code },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException(`Department code "${code}" already exists`);
    }

    if (dto.hodUserId) {
      await this.assertValidHodUser(actor.institutionId, dto.hodUserId);
    }

    return this.prisma.$transaction(async (tx) => {
      const dept = await tx.department.create({
        data: {
          institutionId: actor.institutionId,
          campusId: campus.id,
          code,
          name: dto.name.trim(),
          hodUserId: dto.hodUserId ?? null,
        },
        include: {
          campus: { select: { id: true, code: true, name: true } },
          hod: { select: { id: true, fullName: true, email: true } },
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'DEPARTMENT_CREATED',
          entityType: 'Department',
          entityId: dept.id,
          afterState: {
            code: dept.code,
            name: dept.name,
            campusId: dept.campusId,
            hodUserId: dept.hodUserId,
          },
          ...meta,
        },
        tx,
      );
      return dept;
    });
  }

  async updateDepartment(
    actor: AuthenticatedUser,
    departmentId: string,
    dto: UpdateDepartmentDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.department.findFirst({
      where: { id: departmentId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Department not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'DEPARTMENT_UPDATED',
          entityType: 'Department',
          entityId: existing.id,
          beforeState: { name: existing.name, isActive: existing.isActive },
          afterState: { name: updated.name, isActive: updated.isActive },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  async assignHod(
    actor: AuthenticatedUser,
    departmentId: string,
    dto: AssignHodDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.department.findFirst({
      where: { id: departmentId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Department not found');
    }

    if (dto.hodUserId) {
      await this.assertValidHodUser(actor.institutionId, dto.hodUserId);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.department.update({
        where: { id: existing.id },
        data: { hodUserId: dto.hodUserId },
        include: {
          hod: { select: { id: true, fullName: true, email: true } },
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'DEPARTMENT_HOD_ASSIGNED',
          entityType: 'Department',
          entityId: existing.id,
          beforeState: { hodUserId: existing.hodUserId },
          afterState: { hodUserId: dto.hodUserId },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  // ============================================================================
  // PROGRAMS & BRANCHES (COURSES)
  // ============================================================================

  async listPrograms(institutionId: string, query: ProgramQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.ProgramWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.departmentId ? { departmentId: query.departmentId } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.program.findMany({
        where,
        skip,
        take,
        orderBy: { name: sortOrder },
        include: { department: { select: { id: true, code: true, name: true } } },
      }),
      this.prisma.program.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createProgram(actor: AuthenticatedUser, dto: CreateProgramDto, meta: RequestClientMeta) {
    const department = await this.prisma.department.findFirst({
      where: { id: dto.departmentId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!department) {
      throw new NotFoundException('Department not found');
    }

    const code = dto.code.trim().toUpperCase();
    const duplicate = await this.prisma.program.findFirst({
      where: { institutionId: actor.institutionId, code },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(`Program code "${code}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const program = await tx.program.create({
        data: {
          institutionId: actor.institutionId,
          departmentId: department.id,
          code,
          name: dto.name.trim(),
          durationYears: dto.durationYears,
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'PROGRAM_CREATED',
          entityType: 'Program',
          entityId: program.id,
          afterState: { code: program.code, name: program.name, departmentId: program.departmentId },
          ...meta,
        },
        tx,
      );
      return program;
    });
  }

  async updateProgram(
    actor: AuthenticatedUser,
    programId: string,
    dto: UpdateProgramDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.program.findFirst({
      where: { id: programId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Program not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.program.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.durationYears !== undefined ? { durationYears: dto.durationYears } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'PROGRAM_UPDATED',
          entityType: 'Program',
          entityId: existing.id,
          beforeState: {
            name: existing.name,
            durationYears: existing.durationYears,
            isActive: existing.isActive,
          },
          afterState: {
            name: updated.name,
            durationYears: updated.durationYears,
            isActive: updated.isActive,
          },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  async archiveProgram(actor: AuthenticatedUser, programId: string, meta: RequestClientMeta) {
    const existing = await this.prisma.program.findFirst({
      where: { id: programId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Program not found');
    }

    const activeBranches = await this.prisma.branch.count({
      where: { programId: existing.id, institutionId: actor.institutionId, deletedAt: null },
    });
    if (activeBranches > 0) {
      throw new ConflictException(
        'Cannot archive program with active branches; archive dependent branches first',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.program.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'PROGRAM_ARCHIVED',
          entityType: 'Program',
          entityId: existing.id,
          beforeState: { isActive: existing.isActive, deletedAt: null },
          afterState: { isActive: false, deletedAt: now },
          ...meta,
        },
        tx,
      );
      return { message: 'Program archived successfully', id: existing.id };
    });
  }

  async listBranches(institutionId: string, query: BranchQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.BranchWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.programId ? { programId: query.programId } : {}),
      ...(query.departmentId ? { program: { departmentId: query.departmentId } } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              { name: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.branch.findMany({
        where,
        skip,
        take,
        orderBy: { name: sortOrder },
        include: {
          program: {
            select: {
              id: true,
              code: true,
              name: true,
              departmentId: true,
            },
          },
        },
      }),
      this.prisma.branch.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createBranch(actor: AuthenticatedUser, dto: CreateBranchDto, meta: RequestClientMeta) {
    const program = await this.prisma.program.findFirst({
      where: { id: dto.programId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!program) {
      throw new NotFoundException('Program not found');
    }

    const code = dto.code.trim().toUpperCase();
    const duplicate = await this.prisma.branch.findFirst({
      where: { institutionId: actor.institutionId, code },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(`Branch code "${code}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      const branch = await tx.branch.create({
        data: {
          institutionId: actor.institutionId,
          programId: program.id,
          code,
          name: dto.name.trim(),
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'BRANCH_CREATED',
          entityType: 'Branch',
          entityId: branch.id,
          afterState: { code: branch.code, name: branch.name, programId: branch.programId },
          ...meta,
        },
        tx,
      );
      return branch;
    });
  }

  async updateBranch(
    actor: AuthenticatedUser,
    branchId: string,
    dto: UpdateBranchDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.branch.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'BRANCH_UPDATED',
          entityType: 'Branch',
          entityId: existing.id,
          beforeState: { name: existing.name, isActive: existing.isActive },
          afterState: { name: updated.name, isActive: updated.isActive },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  async archiveBranch(actor: AuthenticatedUser, branchId: string, meta: RequestClientMeta) {
    const existing = await this.prisma.branch.findFirst({
      where: { id: branchId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Branch not found');
    }

    const [sectionsCount, enrollmentsCount, assignmentsCount] = await Promise.all([
      this.prisma.section.count({
        where: { branchId: existing.id, institutionId: actor.institutionId, deletedAt: null },
      }),
      this.prisma.studentEnrollment.count({
        where: { branchId: existing.id, deletedAt: null },
      }),
      this.prisma.coordinatorAssignment.count({
        where: { branchId: existing.id, institutionId: actor.institutionId, deletedAt: null, isActive: true },
      }),
    ]);

    if (sectionsCount > 0 || enrollmentsCount > 0 || assignmentsCount > 0) {
      throw new ConflictException(
        'Cannot archive branch with dependent sections, enrollments, or coordinator assignments',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.branch.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'BRANCH_ARCHIVED',
          entityType: 'Branch',
          entityId: existing.id,
          beforeState: { isActive: existing.isActive, deletedAt: null },
          afterState: { isActive: false, deletedAt: now },
          ...meta,
        },
        tx,
      );
      return { message: 'Branch archived successfully', id: existing.id };
    });
  }

  // ============================================================================
  // ACADEMIC YEARS, SECTIONS & SEMESTERS
  // ============================================================================

  async listAcademicYears(institutionId: string, query: AcademicListQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.AcademicYearWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search ? { label: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.academicYear.findMany({ where, skip, take, orderBy: { startDate: sortOrder } }),
      this.prisma.academicYear.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createAcademicYear(
    actor: AuthenticatedUser,
    dto: CreateAcademicYearDto,
    meta: RequestClientMeta,
  ) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (startDate >= endDate) {
      throw new BadRequestException('Academic year startDate must be earlier than endDate');
    }

    const label = dto.label.trim();
    const duplicate = await this.prisma.academicYear.findFirst({
      where: { institutionId: actor.institutionId, label },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(`Academic year "${label}" already exists`);
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent) {
        await tx.academicYear.updateMany({
          where: { institutionId: actor.institutionId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      const year = await tx.academicYear.create({
        data: {
          institutionId: actor.institutionId,
          label,
          startDate,
          endDate,
          isCurrent: dto.isCurrent,
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACADEMIC_YEAR_CREATED',
          entityType: 'AcademicYear',
          entityId: year.id,
          afterState: { label: year.label, isCurrent: year.isCurrent },
          ...meta,
        },
        tx,
      );

      return year;
    });
  }

  async updateAcademicYear(
    actor: AuthenticatedUser,
    academicYearId: string,
    dto: UpdateAcademicYearDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.academicYear.findFirst({
      where: { id: academicYearId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Academic year not found');
    }

    const nextStart = dto.startDate ? new Date(dto.startDate) : existing.startDate;
    const nextEnd = dto.endDate ? new Date(dto.endDate) : existing.endDate;
    if (nextStart >= nextEnd) {
      throw new BadRequestException('Academic year startDate must be earlier than endDate');
    }

    const nextLabel = dto.label !== undefined ? dto.label.trim() : existing.label;
    if (nextLabel !== existing.label) {
      const duplicate = await this.prisma.academicYear.findFirst({
        where: {
          institutionId: actor.institutionId,
          label: nextLabel,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(`Academic year "${nextLabel}" already exists`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isCurrent === true) {
        await tx.academicYear.updateMany({
          where: { institutionId: actor.institutionId, isCurrent: true, id: { not: existing.id } },
          data: { isCurrent: false },
        });
      }

      const updated = await tx.academicYear.update({
        where: { id: existing.id },
        data: {
          ...(dto.label !== undefined ? { label: nextLabel } : {}),
          ...(dto.startDate !== undefined ? { startDate: nextStart } : {}),
          ...(dto.endDate !== undefined ? { endDate: nextEnd } : {}),
          ...(dto.isCurrent !== undefined ? { isCurrent: dto.isCurrent } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACADEMIC_YEAR_UPDATED',
          entityType: 'AcademicYear',
          entityId: existing.id,
          beforeState: {
            label: existing.label,
            isCurrent: existing.isCurrent,
            isActive: existing.isActive,
          },
          afterState: {
            label: updated.label,
            isCurrent: updated.isCurrent,
            isActive: updated.isActive,
          },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async archiveAcademicYear(
    actor: AuthenticatedUser,
    academicYearId: string,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.academicYear.findFirst({
      where: { id: academicYearId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Academic year not found');
    }
    if (existing.isCurrent) {
      throw new ConflictException('Cannot archive the current active academic year');
    }

    const [semestersCount, sectionsCount, enrollmentsCount, assignmentsCount] = await Promise.all([
      this.prisma.semester.count({
        where: { academicYearId: existing.id, institutionId: actor.institutionId, deletedAt: null },
      }),
      this.prisma.section.count({
        where: { academicYearId: existing.id, institutionId: actor.institutionId, deletedAt: null },
      }),
      this.prisma.studentEnrollment.count({
        where: { academicYearId: existing.id, deletedAt: null },
      }),
      this.prisma.coordinatorAssignment.count({
        where: {
          academicYearId: existing.id,
          institutionId: actor.institutionId,
          deletedAt: null,
          isActive: true,
        },
      }),
    ]);

    if (semestersCount > 0 || sectionsCount > 0 || enrollmentsCount > 0 || assignmentsCount > 0) {
      throw new ConflictException(
        'Cannot archive academic year with dependent semesters, sections, enrollments, or assignments',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.academicYear.update({
        where: { id: existing.id },
        data: { isActive: false, isCurrent: false, deletedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'ACADEMIC_YEAR_ARCHIVED',
          entityType: 'AcademicYear',
          entityId: existing.id,
          beforeState: { isActive: existing.isActive, deletedAt: null },
          afterState: { isActive: false, deletedAt: now },
          ...meta,
        },
        tx,
      );
      return { message: 'Academic year archived successfully', id: existing.id };
    });
  }

  async listSections(institutionId: string, query: SectionQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.SectionWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.branchId ? { branchId: query.branchId } : {}),
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.section.findMany({
        where,
        skip,
        take,
        orderBy: { name: sortOrder },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          academicYear: { select: { id: true, label: true } },
        },
      }),
      this.prisma.section.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createSection(actor: AuthenticatedUser, dto: CreateSectionDto, meta: RequestClientMeta) {
    const [branch, academicYear] = await Promise.all([
      this.prisma.branch.findFirst({
        where: { id: dto.branchId, institutionId: actor.institutionId, deletedAt: null },
        select: { id: true },
      }),
      this.prisma.academicYear.findFirst({
        where: { id: dto.academicYearId, institutionId: actor.institutionId, deletedAt: null },
        select: { id: true },
      }),
    ]);

    if (!branch) {
      throw new NotFoundException('Branch not found');
    }
    if (!academicYear) {
      throw new NotFoundException('Academic year not found');
    }

    const name = dto.name.trim().toUpperCase();
    const duplicate = await this.prisma.section.findFirst({
      where: {
        institutionId: actor.institutionId,
        branchId: branch.id,
        academicYearId: academicYear.id,
        name,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(`Section "${name}" already exists for this branch and year`);
    }

    return this.prisma.$transaction(async (tx) => {
      const section = await tx.section.create({
        data: {
          institutionId: actor.institutionId,
          branchId: branch.id,
          academicYearId: academicYear.id,
          name,
          capacity: dto.capacity ?? null,
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SECTION_CREATED',
          entityType: 'Section',
          entityId: section.id,
          afterState: {
            branchId: section.branchId,
            academicYearId: section.academicYearId,
            name: section.name,
          },
          ...meta,
        },
        tx,
      );
      return section;
    });
  }

  async updateSection(
    actor: AuthenticatedUser,
    sectionId: string,
    dto: UpdateSectionDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.section.findFirst({
      where: { id: sectionId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Section not found');
    }

    const nextName = dto.name !== undefined ? dto.name.trim().toUpperCase() : existing.name;
    if (nextName !== existing.name) {
      const duplicate = await this.prisma.section.findFirst({
        where: {
          institutionId: actor.institutionId,
          branchId: existing.branchId,
          academicYearId: existing.academicYearId,
          name: nextName,
          id: { not: existing.id },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException(`Section "${nextName}" already exists for this branch and year`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.section.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: nextName } : {}),
          ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SECTION_UPDATED',
          entityType: 'Section',
          entityId: existing.id,
          beforeState: {
            name: existing.name,
            capacity: existing.capacity,
            isActive: existing.isActive,
          },
          afterState: {
            name: updated.name,
            capacity: updated.capacity,
            isActive: updated.isActive,
          },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  async archiveSection(actor: AuthenticatedUser, sectionId: string, meta: RequestClientMeta) {
    const existing = await this.prisma.section.findFirst({
      where: { id: sectionId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Section not found');
    }

    const [enrollmentsCount, assignmentsCount] = await Promise.all([
      this.prisma.studentEnrollment.count({
        where: { sectionId: existing.id, deletedAt: null },
      }),
      this.prisma.coordinatorAssignment.count({
        where: {
          sectionId: existing.id,
          institutionId: actor.institutionId,
          deletedAt: null,
          isActive: true,
        },
      }),
    ]);

    if (enrollmentsCount > 0 || assignmentsCount > 0) {
      throw new ConflictException(
        'Cannot archive section with dependent student enrollments or active coordinator assignments',
      );
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      await tx.section.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: now },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SECTION_ARCHIVED',
          entityType: 'Section',
          entityId: existing.id,
          beforeState: { isActive: existing.isActive, deletedAt: null },
          afterState: { isActive: false, deletedAt: now },
          ...meta,
        },
        tx,
      );
      return { message: 'Section archived successfully', id: existing.id };
    });
  }

  async listSemesters(institutionId: string, query: SemesterQueryDto) {
    const { skip, take, page, limit, sortOrder } = getPaginationParams(query);
    const search = query.search?.trim();
    const where: Prisma.SemesterWhereInput = {
      institutionId,
      deletedAt: null,
      ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.semester.findMany({
        where,
        skip,
        take,
        orderBy: { number: sortOrder },
        include: { academicYear: { select: { id: true, label: true } } },
      }),
      this.prisma.semester.count({ where }),
    ]);

    return { items, meta: buildPaginationMeta(page, limit, total) };
  }

  async createSemester(actor: AuthenticatedUser, dto: CreateSemesterDto, meta: RequestClientMeta) {
    const academicYear = await this.prisma.academicYear.findFirst({
      where: { id: dto.academicYearId, institutionId: actor.institutionId, deletedAt: null },
      select: { id: true },
    });
    if (!academicYear) {
      throw new NotFoundException('Academic year not found');
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (startDate >= endDate) {
      throw new BadRequestException('Semester startDate must be earlier than endDate');
    }

    const submissionDeadline = dto.submissionDeadline ? new Date(dto.submissionDeadline) : null;
    const lateSubmissionUntil = dto.lateSubmissionUntil ? new Date(dto.lateSubmissionUntil) : null;

    this.validateLatePolicyDates(
      dto.allowLateSubmissions,
      submissionDeadline,
      lateSubmissionUntil,
    );

    const duplicate = await this.prisma.semester.findFirst({
      where: {
        institutionId: actor.institutionId,
        academicYearId: academicYear.id,
        number: dto.number,
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException(`Semester #${dto.number} already exists for this academic year`);
    }

    return this.prisma.$transaction(async (tx) => {
      const semester = await tx.semester.create({
        data: {
          institutionId: actor.institutionId,
          academicYearId: academicYear.id,
          number: dto.number,
          name: dto.name.trim(),
          startDate,
          endDate,
          submissionDeadline,
          allowLateSubmissions: dto.allowLateSubmissions,
          lateSubmissionUntil,
          status: dto.status,
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SEMESTER_CREATED',
          entityType: 'Semester',
          entityId: semester.id,
          afterState: {
            academicYearId: semester.academicYearId,
            number: semester.number,
            status: semester.status,
          },
          ...meta,
        },
        tx,
      );
      return semester;
    });
  }

  async updateSemesterPolicy(
    actor: AuthenticatedUser,
    semesterId: string,
    dto: UpdateSemesterPolicyDto,
    meta: RequestClientMeta,
  ) {
    const existing = await this.prisma.semester.findFirst({
      where: { id: semesterId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Semester not found');
    }

    const nextAllowLate = dto.allowLateSubmissions ?? existing.allowLateSubmissions;
    const nextDeadline =
      dto.submissionDeadline !== undefined
        ? dto.submissionDeadline
          ? new Date(dto.submissionDeadline)
          : null
        : existing.submissionDeadline;
    const nextLateUntil =
      dto.lateSubmissionUntil !== undefined
        ? dto.lateSubmissionUntil
          ? new Date(dto.lateSubmissionUntil)
          : null
        : existing.lateSubmissionUntil;

    this.validateLatePolicyDates(nextAllowLate, nextDeadline, nextLateUntil);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.semester.update({
        where: { id: existing.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.submissionDeadline !== undefined ? { submissionDeadline: nextDeadline } : {}),
          ...(dto.allowLateSubmissions !== undefined ? { allowLateSubmissions: nextAllowLate } : {}),
          ...(dto.lateSubmissionUntil !== undefined ? { lateSubmissionUntil: nextLateUntil } : {}),
          ...(dto.status !== undefined ? { status: dto.status } : {}),
        },
      });

      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SEMESTER_POLICY_UPDATED',
          entityType: 'Semester',
          entityId: existing.id,
          beforeState: {
            submissionDeadline: existing.submissionDeadline,
            allowLateSubmissions: existing.allowLateSubmissions,
            lateSubmissionUntil: existing.lateSubmissionUntil,
            status: existing.status,
          },
          afterState: {
            submissionDeadline: updated.submissionDeadline,
            allowLateSubmissions: updated.allowLateSubmissions,
            lateSubmissionUntil: updated.lateSubmissionUntil,
            status: updated.status,
          },
          ...meta,
        },
        tx,
      );

      return updated;
    });
  }

  async closeSemester(actor: AuthenticatedUser, semesterId: string, meta: RequestClientMeta) {
    const existing = await this.prisma.semester.findFirst({
      where: { id: semesterId, institutionId: actor.institutionId, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException('Semester not found');
    }
    if (existing.status === SemesterStatus.CLOSED || existing.status === SemesterStatus.ARCHIVED) {
      throw new BadRequestException('Semester is already closed or archived');
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.semester.update({
        where: { id: existing.id },
        data: {
          status: SemesterStatus.CLOSED,
          closedAt: now,
        },
      });
      await this.auditService.record(
        {
          institutionId: actor.institutionId,
          actorId: actor.userId,
          action: 'SEMESTER_CLOSED',
          entityType: 'Semester',
          entityId: existing.id,
          beforeState: { status: existing.status },
          afterState: { status: updated.status, closedAt: now },
          ...meta,
        },
        tx,
      );
      return updated;
    });
  }

  private validateLatePolicyDates(
    allowLate: boolean,
    submissionDeadline: Date | null,
    lateSubmissionUntil: Date | null,
  ): void {
    if (allowLate && submissionDeadline && lateSubmissionUntil && lateSubmissionUntil < submissionDeadline) {
      throw new BadRequestException('lateSubmissionUntil must be on or after submissionDeadline');
    }
  }

  private async assertValidHodUser(institutionId: string, hodUserId: string): Promise<void> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: hodUserId,
        institutionId,
        deletedAt: null,
        isActive: true,
        userRoles: {
          some: { role: { code: { in: [RoleCode.ADMIN, RoleCode.DEPARTMENT_COORDINATOR] } } },
        },
      },
      select: { id: true },
    });
    if (!user) {
      throw new BadRequestException(
        'Assigned department lead must be an active user with the ADMIN or DEPARTMENT_COORDINATOR role',
      );
    }
  }
}
