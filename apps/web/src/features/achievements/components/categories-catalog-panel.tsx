'use client';

import { useState } from 'react';
import { AchievementLevel, RoleCode } from '@cms/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { FormField } from '@/components/common/form-field';
import { ConfirmDialog } from '@/components/common/status-state';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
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
import { Textarea } from '@/components/ui/textarea';
import type { AchievementCatalogItem, AchievementCategoryItem } from '@/features/achievements/api';
import {
  useAchievementMutations,
  useCatalogQuery,
  useCategoriesQuery,
} from '@/features/achievements/hooks';
import {
  type CreateCatalogFormValues,
  createCatalogSchema,
  type CreateCategoryFormValues,
  createCategorySchema,
} from '@/features/achievements/schemas';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { hasAnyRole, useAuthStore } from '@/stores/auth-store';

export function CategoriesCatalogPanel({
  onSelectEventForSubmission,
}: {
  onSelectEventForSubmission?: (event: AchievementCatalogItem) => void;
}) {
  const actor = useAuthStore((state) => state.user);
  const canManage = hasAnyRole(actor, [RoleCode.SUPER_ADMIN, RoleCode.COLLEGE_ADMIN]);

  const [categoryOpen, setCategoryOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<AchievementCategoryItem | null>(null);

  const categoriesQuery = useCategoriesQuery({ limit: 50 });
  const catalogQuery = useCatalogQuery({ limit: 50 });
  const mutations = useAchievementMutations();

  const categoryForm = useForm<CreateCategoryFormValues>({
    resolver: zodResolver(createCategorySchema),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      requiresCertificate: true,
      maxPoints: 100,
    },
  });

  const catalogForm = useForm<CreateCatalogFormValues>({
    resolver: zodResolver(createCatalogSchema),
    defaultValues: {
      categoryId: '',
      title: '',
      organizerName: '',
      level: AchievementLevel.COLLEGE,
      eventDate: '',
      description: '',
    },
  });

  const categoryColumns: DataTableColumn<AchievementCategoryItem>[] = [
    { key: 'code', header: 'Code', render: (r) => <Badge variant="secondary">{r.code}</Badge> },
    {
      key: 'name',
      header: 'Category',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.name}</p>
          {r.description ? (
            <p className="text-xs text-muted-foreground">{r.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'requiresCertificate',
      header: 'Certificate Rule',
      render: (r) => (
        <Badge variant={r.requiresCertificate ? 'info' : 'outline'}>
          {r.requiresCertificate ? 'Certificate Required' : 'Optional'}
        </Badge>
      ),
    },
    {
      key: 'maxPoints',
      header: 'Max Points',
      render: (r) => <span className="tabular-nums">{r.maxPoints ?? '—'}</span>,
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Actions',
            render: (r: AchievementCategoryItem) => (
              <Button variant="ghost" size="sm" onClick={() => setArchiveTarget(r)}>
                <Archive className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                Archive
              </Button>
            ),
          } satisfies DataTableColumn<AchievementCategoryItem>,
        ]
      : []),
  ];

  const catalogColumns: DataTableColumn<AchievementCatalogItem>[] = [
    {
      key: 'title',
      header: 'Event',
      render: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.title}</p>
          <p className="text-xs text-muted-foreground">{r.organizerName}</p>
        </div>
      ),
    },
    { key: 'category', header: 'Category', render: (r) => r.category.name },
    { key: 'level', header: 'Level', render: (r) => <Badge variant="outline">{r.level}</Badge> },
    {
      key: 'eventDate',
      header: 'Date',
      render: (r) => new Date(r.eventDate).toLocaleDateString(),
    },
    ...(onSelectEventForSubmission
      ? [
          {
            key: 'submit',
            header: 'Action',
            render: (r: AchievementCatalogItem) => (
              <Button size="sm" variant="outline" onClick={() => onSelectEventForSubmission(r)}>
                Use in Submission
              </Button>
            ),
          } satisfies DataTableColumn<AchievementCatalogItem>,
        ]
      : []),
  ];

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">Achievement Categories</h2>
            <p className="text-xs text-muted-foreground">
              Category definitions determine point caps and mandatory certificate rules.
            </p>
          </div>
          {canManage ? (
            <Button size="sm" onClick={() => setCategoryOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Create Category
            </Button>
          ) : null}
        </div>
        <DataTable
          columns={categoryColumns}
          data={categoriesQuery.data?.items ?? []}
          rowKey={(r) => r.id}
          isLoading={categoriesQuery.isLoading}
          errorMessage={
            categoriesQuery.error ? getFriendlyErrorMessage(categoriesQuery.error) : null
          }
        />
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">Institutional Event Catalog</h2>
            <p className="text-xs text-muted-foreground">
              Recognized competitions, conferences, and workshops.
            </p>
          </div>
          {canManage ? (
            <Button size="sm" variant="outline" onClick={() => setCatalogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Catalog Event
            </Button>
          ) : null}
        </div>
        <DataTable
          columns={catalogColumns}
          data={catalogQuery.data?.items ?? []}
          rowKey={(r) => r.id}
          isLoading={catalogQuery.isLoading}
          errorMessage={catalogQuery.error ? getFriendlyErrorMessage(catalogQuery.error) : null}
        />
      </section>

      {/* Create Category Modal */}
      <Dialog open={categoryOpen} onOpenChange={setCategoryOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create Achievement Category</DialogTitle>
            <DialogDescription>Configure category rules and certificate requirement.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={categoryForm.handleSubmit(async (v) => {
              await mutations.createCategory.mutateAsync({
                code: v.code,
                name: v.name,
                description: v.description || undefined,
                requiresCertificate: v.requiresCertificate,
                maxPoints: typeof v.maxPoints === 'number' ? v.maxPoints : undefined,
              });
              categoryForm.reset();
              setCategoryOpen(false);
            })}
            className="space-y-3"
          >
            <FormField
              id="cat-code"
              label="Code"
              required
              error={categoryForm.formState.errors.code?.message}
            >
              <Input id="cat-code" placeholder="HACKATHON" {...categoryForm.register('code')} />
            </FormField>
            <FormField
              id="cat-name"
              label="Name"
              required
              error={categoryForm.formState.errors.name?.message}
            >
              <Input id="cat-name" {...categoryForm.register('name')} />
            </FormField>
            <FormField id="cat-desc" label="Description">
              <Textarea id="cat-desc" {...categoryForm.register('description')} />
            </FormField>
            <FormField id="cat-pts" label="Max Points">
              <Input id="cat-pts" type="number" {...categoryForm.register('maxPoints')} />
            </FormField>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" {...categoryForm.register('requiresCertificate')} />
              <span>Require certificate upload before submission</span>
            </label>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCategoryOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createCategory.isPending}>
                Create Category
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create Catalog Modal */}
      <Dialog open={catalogOpen} onOpenChange={setCatalogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Catalog Event</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={catalogForm.handleSubmit(async (v) => {
              await mutations.createCatalog.mutateAsync(v);
              catalogForm.reset();
              setCatalogOpen(false);
            })}
            className="space-y-3"
          >
            <FormField
              id="ev-cat"
              label="Category"
              required
              error={catalogForm.formState.errors.categoryId?.message}
            >
              <Select
                value={catalogForm.watch('categoryId')}
                onValueChange={(val) =>
                  catalogForm.setValue('categoryId', val, { shouldValidate: true })
                }
              >
                <SelectTrigger id="ev-cat">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {(categoriesQuery.data?.items ?? []).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="ev-title" label="Event Title" required>
              <Input id="ev-title" {...catalogForm.register('title')} />
            </FormField>
            <FormField id="ev-org" label="Organizer Name" required>
              <Input id="ev-org" {...catalogForm.register('organizerName')} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField id="ev-lvl" label="Level" required>
                <Select
                  value={catalogForm.watch('level')}
                  onValueChange={(val) => catalogForm.setValue('level', val as AchievementLevel)}
                >
                  <SelectTrigger id="ev-lvl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(AchievementLevel).map((lvl) => (
                      <SelectItem key={lvl} value={lvl}>
                        {lvl}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField id="ev-date" label="Event Date" required>
                <Input id="ev-date" type="date" {...catalogForm.register('eventDate')} />
              </FormField>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setCatalogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutations.createCatalog.isPending}>
                Save Event
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(o) => !o && setArchiveTarget(null)}
        title="Archive category?"
        description={`Soft-archiving "${archiveTarget?.name ?? ''}" hides it from new submissions while keeping existing submissions intact.`}
        confirmLabel="Archive Category"
        variant="destructive"
        isPending={mutations.deleteCategory.isPending}
        onConfirm={() => {
          if (!archiveTarget) return;
          mutations.deleteCategory.mutate(archiveTarget.id, {
            onSuccess: () => setArchiveTarget(null),
          });
        }}
      />
    </div>
  );
}
