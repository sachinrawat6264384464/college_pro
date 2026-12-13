'use client';

import { useEffect } from 'react';
import { EnrollmentStatus } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useMyStudentProfileQuery, useStudentMutations } from '@/features/core/hooks';
import {
  type StudentSelfContactFormValues,
  studentSelfContactSchema,
} from '@/features/core/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function StudentSelfProfileSection() {
  const meQuery = useMyStudentProfileQuery(true);
  const mutations = useStudentMutations();

  const form = useForm<StudentSelfContactFormValues>({
    resolver: zodResolver(studentSelfContactSchema),
    defaultValues: { phone: '', avatarUrl: '' },
  });

  useEffect(() => {
    if (meQuery.data) {
      form.reset({
        phone: meQuery.data.user.phone ?? '',
        avatarUrl: meQuery.data.user.avatarUrl ?? '',
      });
    }
  }, [form, meQuery.data]);

  if (meQuery.isLoading) {
    return <LoadingState rows={4} />;
  }

  if (meQuery.error || !meQuery.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(meQuery.error, 'Unable to load student academic record.')}
        onRetry={() => void meQuery.refetch()}
      />
    );
  }

  const profile = meQuery.data;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Academic Enrollment History</CardTitle>
          <CardDescription>
            Enrollment number and department placements are managed exclusively by administration.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3 text-sm">
            <Badge variant="secondary">Enrollment #{profile.enrollmentNumber}</Badge>
            <Badge variant="outline">Batch {profile.admissionYear}</Badge>
            <Badge variant="success">{profile.status}</Badge>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Department & Branch</TableHead>
                <TableHead>Academic Year</TableHead>
                <TableHead>Section</TableHead>
                <TableHead>Semester</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {profile.enrollments.map((enr) => (
                <TableRow key={enr.id}>
                  <TableCell>
                    {enr.branch.program.department.code} / {enr.branch.code}
                  </TableCell>
                  <TableCell>{enr.academicYear.label}</TableCell>
                  <TableCell>Section {enr.section.name}</TableCell>
                  <TableCell>{enr.semester ? `#${enr.semester.number}` : '—'}</TableCell>
                  <TableCell>
                    <Badge variant={enr.status === EnrollmentStatus.ACTIVE ? 'success' : 'secondary'}>
                      {enr.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Update Contact Details</CardTitle>
          <CardDescription>
            Students may update only phone number and photo URL (ADR-012).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={form.handleSubmit(async (values) => {
              await mutations.updateSelfContact.mutateAsync(values);
            })}
            className="max-w-md space-y-4"
            noValidate
          >
            <FormField
              id="self-phone"
              label="Phone Number"
              error={form.formState.errors.phone?.message}
            >
              <Input id="self-phone" placeholder="+91-9876543210" {...form.register('phone')} />
            </FormField>

            <FormField
              id="self-avatar"
              label="Profile Photo URL"
              error={form.formState.errors.avatarUrl?.message}
            >
              <Input
                id="self-avatar"
                placeholder="https://..."
                aria-invalid={Boolean(form.formState.errors.avatarUrl)}
                {...form.register('avatarUrl')}
              />
            </FormField>

            <Button type="submit" disabled={mutations.updateSelfContact.isPending}>
              {mutations.updateSelfContact.isPending ? 'Saving...' : 'Save Contact Info'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
