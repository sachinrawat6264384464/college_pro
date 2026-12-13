'use client';

import { useState } from 'react';
import { Eye } from 'lucide-react';
import { PageHeader } from '@/components/common/page-header';
import { DataTable, type DataTableColumn } from '@/components/data-table/data-table';
import { FilterBar } from '@/components/data-table/filter-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { AuditLogRecord, SecurityEventRecord } from '@/features/audit/api';
import { useAuditLogsQuery, useSecurityEventsQuery } from '@/features/audit/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function AuditLogsView() {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [actionFilter, setActionFilter] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [selectedAudit, setSelectedAudit] = useState<AuditLogRecord | null>(null);

  const auditQuery = useAuditLogsQuery({
    page,
    limit,
    sortOrder: 'desc',
    action: actionFilter.trim() || undefined,
    entityType: entityTypeFilter.trim() || undefined,
  });

  const securityQuery = useSecurityEventsQuery({
    page,
    limit,
    sortOrder: 'desc',
    eventType: eventTypeFilter.trim() || undefined,
    severity: severityFilter !== 'ALL' ? severityFilter : undefined,
  });

  const auditColumns: DataTableColumn<AuditLogRecord>[] = [
    {
      key: 'action',
      header: 'Action',
      render: (r) => <Badge variant="secondary">{r.action}</Badge>,
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (r) => (
        <div className="text-xs">
          <p className="font-medium text-foreground">{r.entityType}</p>
          <p className="text-muted-foreground">{r.entityId || '—'}</p>
        </div>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (r) =>
        r.actor ? (
          <div className="text-xs">
            <p className="font-medium text-foreground">{r.actor.fullName}</p>
            <p className="text-muted-foreground">{r.actor.email}</p>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">System</span>
        ),
    },
    {
      key: 'createdAt',
      header: 'Timestamp',
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
    {
      key: 'payload',
      header: 'Diff',
      render: (r) => (
        <Button variant="outline" size="sm" onClick={() => setSelectedAudit(r)}>
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Inspect
        </Button>
      ),
    },
  ];

  const securityColumns: DataTableColumn<SecurityEventRecord>[] = [
    {
      key: 'eventType',
      header: 'Event Type',
      render: (r) => <span className="font-medium text-foreground">{r.eventType}</span>,
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (r) => (
        <Badge
          variant={
            r.severity === 'HIGH' || r.severity === 'CRITICAL'
              ? 'destructive'
              : r.severity === 'MEDIUM'
                ? 'warning'
                : 'secondary'
          }
        >
          {r.severity}
        </Badge>
      ),
    },
    {
      key: 'ipAddress',
      header: 'IP Address',
      render: (r) => r.ipAddress || '—',
    },
    {
      key: 'createdAt',
      header: 'Timestamp',
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {new Date(r.createdAt).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Governance & Compliance"
        title="Audit & Security Logs"
        description="Immutable administrative, workflow, and authentication security history for the institution."
        actions={<Badge variant="outline">Immutable Read-Only</Badge>}
      />

      <Tabs
        defaultValue="audit"
        onValueChange={() => {
          setPage(1);
        }}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="audit">Audit Logs</TabsTrigger>
          <TabsTrigger value="security">Security Events</TabsTrigger>
        </TabsList>

        <TabsContent value="audit" className="space-y-4">
          <FilterBar
            hasActiveFilters={Boolean(actionFilter || entityTypeFilter)}
            onResetFilters={() => {
              setActionFilter('');
              setEntityTypeFilter('');
              setPage(1);
            }}
          >
            <Input
              aria-label="Filter by action code"
              placeholder="Action (e.g. SUBMISSION_APPROVED)"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="w-[240px]"
            />
            <Input
              aria-label="Filter by entity type"
              placeholder="Entity type (e.g. User, Semester)"
              value={entityTypeFilter}
              onChange={(e) => {
                setEntityTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-[220px]"
            />
          </FilterBar>

          <DataTable
            columns={auditColumns}
            data={auditQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={auditQuery.isLoading}
            errorMessage={auditQuery.error ? getFriendlyErrorMessage(auditQuery.error) : null}
            pagination={auditQuery.data?.meta}
            onPageChange={setPage}
            onLimitChange={(l) => {
              setLimit(l);
              setPage(1);
            }}
          />
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <FilterBar
            hasActiveFilters={Boolean(eventTypeFilter || severityFilter !== 'ALL')}
            onResetFilters={() => {
              setEventTypeFilter('');
              setSeverityFilter('ALL');
              setPage(1);
            }}
          >
            <Input
              aria-label="Filter by security event type"
              placeholder="Event type (e.g. LOGIN_FAILED)"
              value={eventTypeFilter}
              onChange={(e) => {
                setEventTypeFilter(e.target.value);
                setPage(1);
              }}
              className="w-[240px]"
            />
            <Select
              value={severityFilter}
              onValueChange={(v) => {
                setSeverityFilter(v);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Filter by severity" className="w-[150px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Severities</SelectItem>
                <SelectItem value="LOW">LOW</SelectItem>
                <SelectItem value="MEDIUM">MEDIUM</SelectItem>
                <SelectItem value="HIGH">HIGH</SelectItem>
                <SelectItem value="CRITICAL">CRITICAL</SelectItem>
              </SelectContent>
            </Select>
          </FilterBar>

          <DataTable
            columns={securityColumns}
            data={securityQuery.data?.items ?? []}
            rowKey={(r) => r.id}
            isLoading={securityQuery.isLoading}
            errorMessage={securityQuery.error ? getFriendlyErrorMessage(securityQuery.error) : null}
            pagination={securityQuery.data?.meta}
            onPageChange={setPage}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(selectedAudit)} onOpenChange={(o) => !o && setSelectedAudit(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{selectedAudit?.action}</DialogTitle>
            <DialogDescription>
              {selectedAudit?.entityType} ({selectedAudit?.entityId ?? '—'}) • IP:{' '}
              {selectedAudit?.ipAddress ?? '—'}
            </DialogDescription>
          </DialogHeader>
          {selectedAudit ? (
            <div className="grid gap-4 text-xs sm:grid-cols-2">
              <div>
                <p className="mb-1 font-semibold text-foreground">Before State</p>
                <pre className="max-h-60 overflow-auto rounded-md border bg-muted p-3">
                  {JSON.stringify(selectedAudit.beforeState, null, 2) || 'null'}
                </pre>
              </div>
              <div>
                <p className="mb-1 font-semibold text-foreground">After State</p>
                <pre className="max-h-60 overflow-auto rounded-md border bg-muted p-3">
                  {JSON.stringify(selectedAudit.afterState, null, 2) || 'null'}
                </pre>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
