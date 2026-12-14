import { SplitAuthPortal } from '@/features/auth/components/split-auth-portal';

export default function ForgotPasswordPage() {
  return <SplitAuthPortal initialMode="forgot" syncRouteUrl />;
}
