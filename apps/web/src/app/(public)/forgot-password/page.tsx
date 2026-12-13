import { AuthShell } from '@/components/layout/auth-shell';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Forgot your password?"
      description="Enter your institutional email address to receive a single-use password reset link."
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
