'use client';

import { useState } from 'react';
import { RoleCode } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Plus, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page-header';
import { ConfirmDialog } from '@/components/common/status-state';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
import { FilterBar } from '@/components/data-table/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { UserRecord } from '@/features/core/api';
import {
  useAdminResetUserPasswordMutation,
  useAssignUserRolesMutation,
  useCreateUserMutation,
  useDeleteUserMutation,
  useUpdateUserMutation,
  useUpdateUserStatusMutation,
  useUsersQuery,
} from '@/features/core/hooks';
import {
  type CreateUserFormValues,
  createUserSchema,
  type UpdateUserFormValues,
  updateUserSchema,
} from '@/features/core/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { formatRoleLabel } from '@/lib/navigation';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

const ASSIGNABLE_ROLES: readonly RoleCode[] = [
  RoleCode.SUPER_ADMIN,
  RoleCode.COLLEGE_ADMIN,
  RoleCode.HOD,
  RoleCode.DEPARTMENT_COORDINATOR,
  RoleCode.FACULTY,
  RoleCode.STUDENT,
  RoleCode.AUDITOR,
];

const PROTECTED_ADMIN_ROLES = new Set<RoleCode>([RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);

export function UsersManager() {
  const actor = useAuthStore((state) => state.user);
  const canManage = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);
  const isSuperAdmin = hasAnyRole(actor, [RoleCode.SUPER_ADMIN]);

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'createdAt' | 'fullName' | 'email'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [rolesTarget, setRolesTarget] = useState<UserRecord | null>(null);
  const [selectedRoles, setSelectedRoles] = useState<RoleCode[]>([]);
  const [statusTarget, setStatusTarget] = useState<UserRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserRecord | null>(null);
  const [resetTarget, setResetTarget] = useState<UserRecord | null>(null);
  const [tempPassword, setTempPassword] = useState('');

  const usersQuery = useUsersQuery({
    page,
    limit,
    search: search.trim() || undefined,
    roleCode: roleFilter !== 'ALL' ? (roleFilter as RoleCode) : undefined,
    isActive: statusFilter === 'ACTIVE' ? true : statusFilter === 'INACTIVE' ? false : undefined,
    sortBy,
    sortOrder,
  });

  const createMutation = useCreateUserMutation();
  const updateMutation = useUpdateUserMutation();
  const assignRolesMutation = useAssignUserRolesMutation();
  const updateStatusMutation = useUpdateUserStatusMutation();
  const resetPasswordMutation = useAdminResetUserPasswordMutation();
  const deleteMutation = useDeleteUserMutation();

  const createForm = useForm<CreateUserFormValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: {
      email: '',
      fullName: '',
      phone: '',
      password: '',
      roles: [RoleCode.FACULTY],
    },
  });

  const editForm = useForm<UpdateUserFormValues>({
    resolver: zodResolver(updateUserSchema),
    defaultValues: { fullName: '', phone: '' },
  });

  const selectableRolesForActor = isSuperAdmin
    ? ASSIGNABLE_ROLES
    : ASSIGNABLE_ROLES.filter((role) => !PROTECTED_ADMIN_ROLES.has(role));

  const openEdit = (row: UserRecord) => {
    setEditingUser(row);
    editForm.reset({ fullName: row.fullName, phone: row.phone ?? '' });
  };

  const openRoles = (row: UserRecord) => {
    setRolesTarget(row);
    setSelectedRoles(row.roles);
  };

  const handleCreateSubmit = async (values: CreateUserFormValues) => {
    await createMutation.mutateAsync({
      email: values.email,
      fullName: values.fullName,
      phone: values.phone || undefined,
      password: values.password,
      roles: values.roles,
    });
    createForm.reset();
    setCreateOpen(false);
  };

  const handleEditSubmit = async (values: UpdateUserFormValues) => {
    if (!editingUser) {
      return;
    }
    await updateMutation.mutateAsync({
      id: editingUser.id,
      payload: { fullName: values.fullName, phone: values.phone || undefined },
    });
    setEditingUser(null);
  };

  const columns: DataTableColumn<UserRecord>[] = [
    {
      key: 'fullName',
      header: 'User',
      sortable: true,
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-foreground">{row.fullName}</p>
          <p className="text-xs text-muted-foreground">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Roles',
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {row.roles.map((role) => (
            <Badge key={role} variant="secondary">
              {formatRoleLabel(role)}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (row) => (
        <Badge variant={row.isActive ? 'success' : 'secondary'}>
          {row.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      sortable: true,
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (row: UserRecord) => {
              const targetHasProtected = row.roles.some((r) => PROTECTED_ADMIN_ROLES.has(r));
              const lockedForCollegeAdmin = !isSuperAdmin && targetHasProtected;
              return (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={lockedForCollegeAdmin}
                    onClick={() => openEdit(row)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={lockedForCollegeAdmin}
                    onClick={() => openRoles(row)}
                    title="Assign roles"
                  >
                    <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                    Roles
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={lockedForCollegeAdmin}
                    onClick={() => setStatusTarget(row)}
                  >
                    {row.isActive ? (
                      <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {row.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={lockedForCollegeAdmin}
                    onClick={() => {
                      setResetTarget(row);
                      setTempPassword('');
                    }}
                    aria-label={`Reset password for ${row.fullName}`}
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={lockedForCollegeAdmin || actor?.id === row.id}
                    onClick={() => setDeleteTarget(row)}
                    aria-label={`Archive ${row.fullName}`}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                  </Button>
                </div>
              );
            },
          } satisfies DataTableColumn<UserRecord>,
        ]
      : []),
  ];

  const hasActiveFilters = Boolean(search || roleFilter !== 'ALL' || statusFilter !== 'ALL');

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Access Control"
        title="User Directory"
        description={
          canManage
            ? 'Create institutional accounts, manage role assignments, reset passwords, and control account activation.'
            : 'Read-only directory of institutional user accounts and active roles.'
        }
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create User
            </Button>
          ) : (
            <Badge variant="outline">Read-Only Access</Badge>
          )
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by name, email, or phone..."
        hasActiveFilters={hasActiveFilters}
        onResetFilters={() => {
          setSearch('');
          setRoleFilter('ALL');
          setStatusFilter('ALL');
          setPage(1);
        }}
      >
        <Select
          value={roleFilter}
          onValueChange={(val) => {
            setRoleFilter(val);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by role" className="w-[180px]">
            <SelectValue placeholder="All roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Roles</SelectItem>
            {ASSIGNABLE_ROLES.map((role) => (
              <SelectItem key={role} value={role}>
                {formatRoleLabel(role)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={statusFilter}
          onValueChange={(val) => {
            setStatusFilter(val);
            setPage(1);
          }}
        >
          <SelectTrigger aria-label="Filter by status" className="w-[150px]">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="ACTIVE">Active</SelectItem>
            <SelectItem value="INACTIVE">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>

      <DataTable
        columns={columns}
        data={usersQuery.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={usersQuery.isLoading}
        errorMessage={usersQuery.error ? getFriendlyErrorMessage(usersQuery.error) : null}
        onRetry={() => void usersQuery.refetch()}
        sortBy={sortBy}
        sortOrder={sortOrder}
        onSortChange={(nextKey, nextOrder) => {
          setSortBy(nextKey as 'createdAt' | 'fullName' | 'email');
          setSortOrder(nextOrder);
          setPage(1);
        }}
        pagination={usersQuery.data?.meta}
        onPageChange={setPage}
        onLimitChange={(nextLimit) => {
          setLimit(nextLimit);
          setPage(1);
        }}
      />

      {/* Create User Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Institutional User</DialogTitle>
            <DialogDescription>
              Create a new staff, coordinator, HOD, faculty, or auditor account.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={createForm.handleSubmit(handleCreateSubmit)} className="space-y-4">
            <FormField
              id="create-user-name"
              label="Full Name"
              required
              error={createForm.formState.errors.fullName?.message}
            >
              <Input id="create-user-name" {...createForm.register('fullName')} />
            </FormField>
            <FormField
              id="create-user-email"
              label="Institutional Email"
              required
              error={createForm.formState.errors.email?.message}
            >
              <Input id="create-user-email" type="email" {...createForm.register('email')} />
            </FormField>
            <FormField
              id="create-user-phone"
              label="Phone"
              error={createForm.formState.errors.phone?.message}
            >
              <Input id="create-user-phone" {...createForm.register('phone')} />
            </FormField>
            <FormField
              id="create-user-password"
              label="Initial Password"
              required
              hint="Min 8 chars with uppercase, lowercase, number, and symbol."
              error={createForm.formState.errors.password?.message}
            >
              <Input id="create-user-password" type="password" {...createForm.register('password')} />
            </FormField>
            <div className="space-y-1.5">
              <p className="text-sm font-medium">Assigned Roles *</p>
              <div className="grid grid-cols-2 gap-2 rounded-md border p-3 text-sm">
                {selectableRolesForActor.map((role) => {
                  const currentRoles = createForm.watch('roles');
                  const checked = currentRoles.includes(role);
                  return (
                    <label key={role} className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...currentRoles, role]
                            : currentRoles.filter((r) => r !== role);
                          createForm.setValue('roles', next, { shouldValidate: true });
                        }}
                      />
                      <span>{formatRoleLabel(role)}</span>
                    </label>
                  );
                })}
              </div>
              {createForm.formState.errors.roles ? (
                <p className="text-xs font-medium text-destructive">
                  {createForm.formState.errors.roles.message}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating...' : 'Create User'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit User Modal */}
      <Dialog open={Boolean(editingUser)} onOpenChange={(o) => !o && setEditingUser(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit User</DialogTitle>
            <DialogDescription>{editingUser?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={editForm.handleSubmit(handleEditSubmit)} className="space-y-4">
            <FormField
              id="edit-user-name"
              label="Full Name"
              required
              error={editForm.formState.errors.fullName?.message}
            >
              <Input id="edit-user-name" {...editForm.register('fullName')} />
            </FormField>
            <FormField
              id="edit-user-phone"
              label="Phone"
              error={editForm.formState.errors.phone?.message}
            >
              <Input id="edit-user-phone" {...editForm.register('phone')} />
            </FormField>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Roles Modal */}
      <Dialog open={Boolean(rolesTarget)} onOpenChange={(o) => !o && setRolesTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign Roles — {rolesTarget?.fullName}</DialogTitle>
            <DialogDescription>
              {isSuperAdmin
                ? 'Select active roles for this account.'
                : 'Only Super Admin can assign Super Admin or College Admin roles.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 rounded-md border p-3 text-sm">
            {selectableRolesForActor.map((role) => (
              <label key={role} className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedRoles.includes(role)}
                  onChange={(e) => {
                    setSelectedRoles((prev) =>
                      e.target.checked ? [...prev, role] : prev.filter((r) => r !== role),
                    );
                  }}
                />
                <span>{formatRoleLabel(role)}</span>
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRolesTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={selectedRoles.length === 0 || assignRolesMutation.isPending}
              onClick={() => {
                if (!rolesTarget) return;
                assignRolesMutation.mutate(
                  { id: rolesTarget.id, roles: selectedRoles },
                  { onSuccess: () => setRolesTarget(null) },
                );
              }}
            >
              {assignRolesMutation.isPending ? 'Updating...' : 'Save Roles'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Admin Reset Password Modal */}
      <Dialog open={Boolean(resetTarget)} onOpenChange={(o) => !o && setResetTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset User Password</DialogTitle>
            <DialogDescription>
              Leave temporary password empty to send a reset email to {resetTarget?.email}.
            </DialogDescription>
          </DialogHeader>
          <FormField
            id="admin-temp-password"
            label="Optional Temporary Password"
            hint="If provided, must meet strong password requirements (8+ chars, mixed case, digit, symbol)."
          >
            <Input
              id="admin-temp-password"
              type="password"
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
            />
          </FormField>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={resetPasswordMutation.isPending}
              onClick={() => {
                if (!resetTarget) return;
                resetPasswordMutation.mutate(
                  { id: resetTarget.id, temporaryPassword: tempPassword.trim() || undefined },
                  { onSuccess: () => setResetTarget(null) },
                );
              }}
            >
              {resetPasswordMutation.isPending ? 'Processing...' : 'Reset Password'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={(o) => !o && setStatusTarget(null)}
        title={statusTarget?.isActive ? 'Deactivate user account?' : 'Activate user account?'}
        description={
          statusTarget?.isActive
            ? `${statusTarget.fullName} will immediately be blocked from signing in and active sessions will fail validation.`
            : `${statusTarget?.fullName} will regain access to the portal.`
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        variant={statusTarget?.isActive ? 'destructive' : 'default'}
        isPending={updateStatusMutation.isPending}
        onConfirm={() => {
          if (!statusTarget) return;
          updateStatusMutation.mutate(
            { id: statusTarget.id, isActive: !statusTarget.isActive },
            { onSuccess: () => setStatusTarget(null) },
          );
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Archive user account?"
        description={`Soft-archiving ${deleteTarget?.fullName ?? 'this user'} revokes access while preserving audit and review history.`}
        confirmLabel="Archive User"
        variant="destructive"
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          deleteMutation.mutate(deleteTarget.id, { onSuccess: () => setDeleteTarget(null) });
        }}
      />
    </div>
  );
}
