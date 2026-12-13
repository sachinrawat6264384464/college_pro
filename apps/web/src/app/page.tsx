import { AuthShell } from '@/components/layout/auth-shell';
import { Badge } from '@/components/ui/badge';

export default function HomePage() {
  return (
    <AuthShell
      title="Institutional Portal"
      description="Multi-department academic structure, student achievement submissions, and certificate verification platform."
      footer="Phase 5 Stage 2: Shared Design System & Application Shell ready. Authentication routes will be enabled in Stage 3."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">Design System Active</Badge>
          <Badge variant="outline">RBAC & Scope-Ready</Badge>
        </div>
        <p className="text-sm leading-relaxed text-muted-foreground">
          All backend APIs (`/api/v1`) and Neon PostgreSQL services are online. Role-based dashboards
          and sign-in workflows are being integrated sequentially.
        </p>
      </div>
    </AuthShell>
  );
}
