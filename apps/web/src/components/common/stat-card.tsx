import type { ReactNode } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface StatCardProps {
  label: string;
  value: string | number;
  helper?: string;
  icon?: ReactNode;
  className?: string;
}

export function StatCard({ label, value, helper, icon, className }: StatCardProps) {
  return (
    <Card className={cn('shadow-sm', className)}>
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {label}
            </p>
            <p className="tabular-nums text-2xl font-semibold tracking-tight text-foreground">
              {value}
            </p>
            {helper ? <p className="text-xs text-muted-foreground">{helper}</p> : null}
          </div>
          {icon ? (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#b7ff00]/35 text-[#111214]">
              {icon}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
