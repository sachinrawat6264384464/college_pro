import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { AuthShell } from '@/components/layout/auth-shell';
import { Button } from '@/components/ui/button';

export default function UnauthorizedPage() {
  return (
    <AuthShell
      title="Access Denied (403)"
      description="You do not have permission to view this resource or perform this action."
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-md border border-destructive/25 bg-destructive/10 p-3.5 text-sm text-foreground">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p>
            Access decisions are verified server-side against your assigned role and department
            scope. Contact your college administrator if you believe your access should be updated.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/dashboard">Go to Dashboard</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/login">Sign in with another account</Link>
          </Button>
        </div>
      </div>
    </AuthShell>
  );
}
