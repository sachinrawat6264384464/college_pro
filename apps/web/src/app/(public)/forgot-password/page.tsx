import { AuthShell } from '@/components/layout/auth-shell';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Reset access."
      description="Enter your institutional email to receive a reset link."
      liquidSide="left"
      heroTitle={'Welcome\nback.'}
      heroSubtitle="Sign in or recover your workspace credentials."
      footer="College Management System • Enterprise Edition"
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
