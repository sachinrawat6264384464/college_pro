import {
  AchievementLevel,
  CertificateVerificationStatus,
  RoleCode,
  SemesterStatus,
  SubmissionStatus,
} from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReviewDetailView } from '@/features/reviews/components/review-detail-view';
import { ReviewQueueView } from '@/features/reviews/components/review-queue-view';
import { useAuthStore } from '@/stores/auth-store';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function jsonResponse(data: unknown, meta?: unknown): Response {
  return new Response(
    JSON.stringify({
      success: true,
      data,
      ...(meta ? { meta } : {}),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function setActor(role: RoleCode, id = 'actor-1') {
  act(() => {
    useAuthStore.getState().setAuthenticated('valid-token', {
      id,
      institutionId: 'inst-1',
      email: `${role.toLowerCase()}@college.edu`,
      fullName: `${role} User`,
      phone: null,
      avatarUrl: null,
      roles: [role],
      lastLoginAt: null,
    });
  });
}

function buildSampleReviewDetail(status: SubmissionStatus) {
  return {
    id: 'sub-1',
    eventName: 'IEEE Robotics Finals',
    organizerName: 'IEEE',
    level: AchievementLevel.NATIONAL,
    achievementDate: '2026-10-12T00:00:00.000Z',
    positionOrAward: 'First Prize',
    description: 'Autonomous rover prototype.',
    status,
    isLate: true,
    submissionVersion: 1,
    submittedAt: new Date().toISOString(),
    lastReviewedAt: null,
    student: {
      id: 'stu-1',
      enrollmentNumber: '2026ECE004',
      user: { id: 'u-stu', fullName: 'Riya Patel', email: 'riya@college.edu' },
    },
    category: {
      id: 'cat-1',
      code: 'TECH',
      name: 'Technical Competitions',
      requiresCertificate: true,
      maxPoints: 100,
    },
    semester: {
      id: 'sem-1',
      number: 5,
      name: 'Semester 5',
      status: SemesterStatus.ACTIVE,
      submissionDeadline: '2026-10-20T00:00:00.000Z',
    },
    enrollment: {
      id: 'enr-1',
      branch: {
        id: 'b-1',
        code: 'ECE',
        name: 'Electronics',
        program: {
          id: 'p-1',
          code: 'BTECH',
          name: 'B.Tech',
          department: { id: 'd-1', code: 'ECE', name: 'Electronics' },
        },
      },
      academicYear: { id: 'ay-1', label: '2026-2027' },
      section: { id: 's-1', name: 'B' },
    },
    certificates: [
      {
        id: 'cert-1',
        originalFilename: 'ieee-cert.pdf',
        mimeType: 'application/pdf',
        byteSize: 15000,
        sha256Hash: 'ffeeddccbbaa99887766554433221100',
        verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
        duplicateWarning: true,
        verifiedAt: null,
        archivedAt: null,
        createdAt: new Date().toISOString(),
      },
    ],
    _count: { reviews: 0, certificates: 1 },
    achievement: null,
    reviews: [],
    statusHistory: [],
    duplicateSummary: {
      hasDuplicateWarning: true,
      flaggedCertificateCount: 1,
      flaggedCertificateIds: ['cert-1'],
    },
  };
}

describe('Approval Workflow Screens', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession(null);
  });

  it('renders ReviewQueueView with duplicate warning indicators and role-appropriate labels', async () => {
    const sampleDetail = buildSampleReviewDetail(SubmissionStatus.SUBMITTED);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/reviews/queue')) {
        return jsonResponse(
          [
            {
              ...sampleDetail,
              hasDuplicateWarning: true,
              duplicateCertificateCount: 1,
            },
          ],
          { page: 1, limit: 10, total: 1, totalPages: 1 },
        );
      }
      return jsonResponse([], { page: 1, limit: 100, total: 0, totalPages: 1 });
    });

    setActor(RoleCode.HOD);
    const { unmount } = renderWithQuery(<ReviewQueueView />);
    expect(await screen.findByText('IEEE Robotics Finals')).toBeInTheDocument();
    expect(screen.getByText('Read-Only Monitoring')).toBeInTheDocument();
    expect(screen.getByText('Duplicate SHA-256')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Inspect' })).toHaveAttribute('href', '/reviews/sub-1');
    unmount();

    setActor(RoleCode.DEPARTMENT_COORDINATOR);
    renderWithQuery(<ReviewQueueView />);
    expect(await screen.findByRole('link', { name: 'Review' })).toHaveAttribute(
      'href',
      '/reviews/sub-1',
    );
  });

  it('enforces Coordinator remarks validation on Reject and hides Admin Override from Coordinator', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/reviews/submissions/sub-1')) {
        return jsonResponse(buildSampleReviewDetail(SubmissionStatus.SUBMITTED));
      }
      if (url.endsWith('/submissions/sub-1/reject') && init?.method === 'POST') {
        return jsonResponse(buildSampleReviewDetail(SubmissionStatus.REJECTED));
      }
      return jsonResponse({});
    });

    setActor(RoleCode.DEPARTMENT_COORDINATOR, 'coord-1');
    renderWithQuery(<ReviewDetailView submissionId="sub-1" />);

    expect(
      await screen.findByText(/Duplicate SHA-256 Certificate Alert \(1 flagged\)/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Admin Override' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Rejection' }));
    expect(
      await screen.findByText('Remarks of at least 3 characters are mandatory'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Mandatory Rejection Reason/),
      'Certificate does not match student name.',
    );
    await user.click(screen.getByRole('button', { name: 'Confirm Rejection' }));

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) => String(url).endsWith('/submissions/sub-1/reject') && init?.method === 'POST',
        ),
      ).toBe(true);
    });
  });

  it('supports Admin Override with mandatory reason + confirmation and keeps HOD read-only', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/reviews/submissions/sub-1')) {
        return jsonResponse(buildSampleReviewDetail(SubmissionStatus.REJECTED));
      }
      if (url.endsWith('/submissions/sub-1/override') && init?.method === 'POST') {
        return jsonResponse(buildSampleReviewDetail(SubmissionStatus.APPROVED));
      }
      return jsonResponse({});
    });

    // HOD must remain read-only
    setActor(RoleCode.HOD);
    const { unmount } = renderWithQuery(<ReviewDetailView submissionId="sub-1" />);
    expect(await screen.findByText('Read-Only Monitoring')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Admin Override' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
    unmount();

    // College Admin executes Override with mandatory reason + ConfirmDialog
    setActor(RoleCode.COLLEGE_ADMIN);
    renderWithQuery(<ReviewDetailView submissionId="sub-1" />);
    await user.click(await screen.findByRole('button', { name: 'Admin Override' }));

    await user.click(screen.getByRole('button', { name: 'Review & Confirm Override' }));
    expect(
      await screen.findByText('An explicit override reason (min 5 chars) is mandatory'),
    ).toBeInTheDocument();

    await user.type(
      screen.getByLabelText(/Mandatory Override Reason/),
      'Original certificate verified by dean office.',
    );
    await user.click(screen.getByRole('button', { name: 'Review & Confirm Override' }));

    expect(screen.getByRole('alertdialog')).toHaveTextContent('Execute Admin Override');
    await user.click(screen.getByRole('button', { name: 'Execute Override' }));

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/submissions/sub-1/override') && init?.method === 'POST',
        ),
      ).toBe(true);
    });
  });
});
