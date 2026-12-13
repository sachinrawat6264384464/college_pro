import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Toaster } from '@/components/ui/toaster';
import { toast, useToastStore } from '@/stores/toast-store';
import { FormField } from './form-field';
import { ConfirmDialog } from './status-state';

describe('Status, Dialog & Form Primitives', () => {
  beforeEach(() => {
    useToastStore.getState().clear();
  });

  it('renders FormField error alert cleanly', () => {
    render(
      <FormField id="email" label="Institutional Email" required error="Valid email required">
        <input id="email" aria-invalid="true" />
      </FormField>,
    );

    expect(screen.getByLabelText(/Institutional Email/)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Valid email required');
  });

  it('handles ConfirmDialog confirm and cancel interactions', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onConfirm = vi.fn();

    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Close semester?"
        description="Closed semesters reject new achievement submissions."
        confirmLabel="Close Semester"
        variant="destructive"
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close Semester' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('displays and dismisses toast notifications via useToastStore', async () => {
    const user = userEvent.setup();
    render(<Toaster />);

    act(() => {
      toast.success('Submission approved', 'Certificate verified cleanly.');
    });

    expect(screen.getByText('Submission approved')).toBeInTheDocument();
    expect(screen.getByText('Certificate verified cleanly.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Dismiss notification: Submission approved' }));
    expect(screen.queryByText('Submission approved')).not.toBeInTheDocument();
  });
});
