'use client';

import { SplitAuthPortal } from '@/features/auth/components/split-auth-portal';

export default function LoginPage() {
  return <SplitAuthPortal initialMode="login" syncRouteUrl />;
}
