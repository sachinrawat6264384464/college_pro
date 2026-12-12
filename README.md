# college_pro

Enterprise Multi-Department College Management and Student Achievement Management Platform.

## Architecture & Stack
- **Monorepo:** `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`)
- **Frontend (`apps/web`):** Next.js (App Router), React, TypeScript, Tailwind CSS, Shadcn UI, TanStack Query, React Hook Form, Zod, Recharts, Zustand
- **Backend (`apps/api`):** NestJS Modular Monolith, TypeScript, Prisma ORM, Argon2id, JWT + rotating HTTP-only cookies, RBAC & Scope-based isolation, Swagger/OpenAPI
- **Database:** PostgreSQL (local PostgreSQL for dev; Neon PostgreSQL with PgBouncer pooling for production)
- **File Storage:** Cloudinary (private/authenticated delivery + SHA-256 duplicate detection)

## Current Implementation Status
See [docs/PROJECT-PROGRESS.md](docs/PROJECT-PROGRESS.md) for phase-by-phase progress.
