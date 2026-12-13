'use client';

import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { NavSection } from '@/lib/navigation';
import { cn } from '@/lib/utils';

interface SidebarNavProps {
  sections: NavSection[];
  pathname: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
}

function isRouteActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') {
    return pathname === '/dashboard';
  }
  if (href === '/submissions') {
    return pathname === '/submissions' || pathname.startsWith('/submissions/new');
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarContent({
  sections,
  pathname,
  collapsed = false,
  onToggleCollapse,
  onNavigate,
}: SidebarNavProps) {
  return (
    <div className="flex h-full flex-col bg-card">
      <div className="flex h-16 items-center justify-between border-b px-4">
        <Link
          href="/dashboard"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#b7ff00] text-[#111214] shadow-sm">
            <svg width="18" height="13" viewBox="0 0 40 28" fill="none" aria-hidden="true">
              <path
                d="M2.5 23.5L11.2 6.8C12.3 4.7 15.2 4.6 16.5 6.6L20.4 13L25.1 5.6C26.4 3.5 29.5 3.6 30.6 5.8L38 20.5C38.8 22.1 37.6 24 35.8 24H27.4C26 24 24.8 23.1 24.4 21.8L22.5 16.4L19.1 21.8C18.5 22.8 17.4 23.5 16.1 23.5H2.5Z"
                fill="currentColor"
              />
            </svg>
          </div>
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-foreground">CampusCore</p>
              <p className="truncate text-[11px] text-muted-foreground">College Management</p>
            </div>
          ) : null}
        </Link>

        {onToggleCollapse ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={onToggleCollapse}
            className="hidden h-8 w-8 lg:inline-flex"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        ) : null}
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {sections.map((section) => (
          <div key={section.id} className="space-y-1">
            {!collapsed ? (
              <p className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {section.label}
              </p>
            ) : null}
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(pathname, item.href);
                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active
                          ? 'bg-[#b7ff00] font-semibold text-[#111214] shadow-sm'
                          : 'text-muted-foreground hover:bg-[#b7ff00]/25 hover:text-[#111214]',
                        collapsed && 'justify-center px-2',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

export function DesktopSidebar(props: SidebarNavProps) {
  return (
    <aside
      className={cn(
        'hidden shrink-0 border-r bg-card lg:block',
        props.collapsed ? 'w-[72px]' : 'w-64',
      )}
    >
      <div className="sticky top-0 h-screen">
        <SidebarContent {...props} />
      </div>
    </aside>
  );
}

export function MobileNavDrawer({
  open,
  onOpenChange,
  sections,
  pathname,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sections: NavSection[];
  pathname: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="left-0 top-0 h-screen max-h-none w-72 max-w-[85vw] translate-x-0 translate-y-0 rounded-none border-r p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Navigation Menu</DialogTitle>
          <DialogDescription>Navigate across authorized college modules</DialogDescription>
        </DialogHeader>
        <SidebarContent
          sections={sections}
          pathname={pathname}
          onNavigate={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
