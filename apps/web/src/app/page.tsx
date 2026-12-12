export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-16">
      <div className="w-full max-w-xl rounded-lg border bg-card p-8 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Institutional Portal
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
          College Management System
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Multi-department academic structure, student achievement submissions, and certificate
          verification platform. Sign in with your institutional account once authentication
          modules are enabled in Phase 3.
        </p>
      </div>
    </main>
  );
}
