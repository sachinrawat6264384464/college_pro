import {
  AchievementLevel,
  CertificateVerificationStatus,
  RoleCode,
  SemesterStatus,
  SubmissionStatus,
} from '@cms/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CertificateManagerCard } from '@/features/achievements/components/certificate-manager-card';
import { SubmissionDetailView } from '@/features/achievements/components/submission-detail-view';
import { validateCertificateClientFile } from '@/features/achievements/schemas';
import { useAuthStore } from '@/stores/auth-store';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => '/submissions/sub-1',
  useSearchParams: () => new URLSearchParams(),
}));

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

describe('Achievements & Certificates Screens', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearSession(null);
  });

  it('validates certificate extension, MIME type, and 5MB size limit client-side', () => {
    const exe = new File(['abc'], 'payload.exe', { type: 'application/octet-stream' });
    expect(validateCertificateClientFile(exe)).toContain('Only PDF, JPG, and PNG');

    const bigPdf = new File([new Uint8Array(5 * 1024 * 1024 + 10)], 'huge.pdf', {
      type: 'application/pdf',
    });
    expect(validateCertificateClientFile(bigPdf)).toContain('5 MB');

    const validPdf = new File(['%PDF-1.4'], 'winner.pdf', { type: 'application/pdf' });
    expect(validateCertificateClientFile(validPdf)).toBeNull();
  });

  it('enforces RBAC on CertificateManagerCard and renders signed preview & duplicate inspection', async () => {
    const user = userEvent.setup();
    const cert = {
      id: 'cert-1',
      originalFilename: 'hackathon-cert.pdf',
      mimeType: 'application/pdf',
      byteSize: 20480,
      sha256Hash: 'aabbccddeeff00112233445566778899',
      verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
      duplicateWarning: true,
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/certificates/cert-1/download?mode=preview')) {
        return jsonResponse({
          certificateId: 'cert-1',
          submissionId: 'sub-1',
          originalFilename: 'hackathon-cert.pdf',
          mimeType: 'application/pdf',
          byteSize: 20480,
          verificationStatus: CertificateVerificationStatus.FLAGGED_DUPLICATE,
          duplicateWarning: true,
          mode: 'preview',
          expiresInSeconds: 120,
          expiresAt: new Date(Date.now() + 120_000).toISOString(),
          url: 'https://res.cloudinary.com/demo/raw/authenticated/signed-cert.pdf',
        });
      }
      if (url.includes('/certificates/cert-1/duplicates')) {
        return jsonResponse({
          certificateId: 'cert-1',
          sha256Hash: cert.sha256Hash,
          duplicateWarning: true,
          totalMatches: 1,
          matches: [
            {
              id: 'cert-0',
              submissionId: 'sub-0',
              originalFilename: 'team-cert.pdf',
              verificationStatus: CertificateVerificationStatus.VERIFIED,
              createdAt: new Date().toISOString(),
              submission: {
                id: 'sub-0',
                eventName: 'Team Hackathon',
                organizerName: 'IEEE',
                status: SubmissionStatus.APPROVED,
                submittedAt: new Date().toISOString(),
                student: {
                  id: 'stu-0',
                  enrollmentNumber: '2026CSE002',
                  user: { fullName: 'Teammate One' },
                },
              },
            },
          ],
        });
      }
      return jsonResponse({});
    });

    // Non-owner Student cannot view another student's certificates
    setActor(RoleCode.STUDENT);
    const { unmount } = renderWithQuery(
      <CertificateManagerCard
        submissionId="sub-1"
        submissionStatus={SubmissionStatus.SUBMITTED}
        certificates={[cert]}
        isStudentOwner={false}
      />,
    );
    expect(screen.getByText(/restricted to student owners/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview' })).not.toBeInTheDocument();
    unmount();

    // Coordinator sees Duplicate Warning + Inspect Matches + Signed Preview
    setActor(RoleCode.DEPARTMENT_COORDINATOR);
    renderWithQuery(
      <CertificateManagerCard
        submissionId="sub-1"
        submissionStatus={SubmissionStatus.SUBMITTED}
        certificates={[cert]}
        isStudentOwner={false}
      />,
    );

    expect(screen.getByText('Duplicate SHA-256 Warning')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByTitle('Certificate preview: hackathon-cert.pdf')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close dialog' }));
    await user.click(screen.getByRole('button', { name: 'Inspect Matches' }));
    expect(await screen.findByText('Team Hackathon')).toBeInTheDocument();
    expect(screen.getByText('Teammate One (2026CSE002)')).toBeInTheDocument();
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes('/certificates/cert-1/duplicates')),
    ).toBe(true);
  });

  it('requires certificate before submit on Draft and highlights CHANGES_REQUESTED feedback', async () => {
    const user = userEvent.setup();
    let mode: 'draft-no-cert' | 'changes-with-cert' = 'draft-no-cert';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/achievement-categories')) {
        return jsonResponse(
          [
            {
              id: 'cat-1',
              code: 'HACK',
              name: 'Hackathon',
              description: null,
              requiresCertificate: true,
              maxPoints: 100,
              isActive: true,
            },
          ],
          { page: 1, limit: 50, total: 1, totalPages: 1 },
        );
      }
      if (url.endsWith('/submissions/sub-1/submit') && init?.method === 'POST') {
        return jsonResponse({ id: 'sub-1', status: SubmissionStatus.SUBMITTED, isLate: true });
      }
      if (url.endsWith('/submissions/sub-1')) {
        return jsonResponse({
          id: 'sub-1',
          eventName: 'AI Summit Hackathon',
          organizerName: 'ACM',
          level: AchievementLevel.NATIONAL,
          achievementDate: '2026-11-02T00:00:00.000Z',
          positionOrAward: 'Finalist',
          description: 'Built an accessible campus assistant.',
          status:
            mode === 'draft-no-cert' ? SubmissionStatus.DRAFT : SubmissionStatus.CHANGES_REQUESTED,
          isLate: mode === 'changes-with-cert',
          submissionVersion: mode === 'draft-no-cert' ? 1 : 2,
          submittedAt: null,
          lastReviewedAt: null,
          createdAt: new Date().toISOString(),
          student: {
            id: 'stu-1',
            enrollmentNumber: '2026CSE001',
            user: { id: 'u-stu', fullName: 'Aarav Sharma', email: 'aarav@college.edu' },
          },
          category: {
            id: 'cat-1',
            code: 'HACK',
            name: 'Hackathon',
            requiresCertificate: true,
            maxPoints: 100,
          },
          semester: {
            id: 'sem-1',
            number: 5,
            name: 'Semester 5',
            status: SemesterStatus.ACTIVE,
            submissionDeadline: '2026-11-10T00:00:00.000Z',
            allowLateSubmissions: true,
            lateSubmissionUntil: '2026-11-20T00:00:00.000Z',
          },
          enrollment: {
            id: 'enr-1',
            branch: {
              id: 'b-1',
              code: 'CSE',
              name: 'Computer Science',
              program: {
                id: 'p-1',
                code: 'BTECH',
                name: 'B.Tech',
                department: { id: 'd-1', code: 'CSE', name: 'CSE Dept' },
              },
            },
            academicYear: { id: 'ay-1', label: '2026-2027' },
            section: { id: 's-1', name: 'A' },
          },
          _count: { certificates: mode === 'draft-no-cert' ? 0 : 1, reviews: 1 },
          achievement: null,
          certificates:
            mode === 'draft-no-cert'
              ? []
              : [
                  {
                    id: 'cert-1',
                    originalFilename: 'proof.png',
                    mimeType: 'image/png',
                    byteSize: 10240,
                    sha256Hash: '11223344556677889900aabbccddeeff',
                    verificationStatus: CertificateVerificationStatus.PENDING,
                    duplicateWarning: false,
                    verifiedAt: null,
                    createdAt: new Date().toISOString(),
                  },
                ],
          reviews:
            mode === 'draft-no-cert'
              ? []
              : [
                  {
                    id: 'rev-1',
                    previousStatus: SubmissionStatus.UNDER_REVIEW,
                    newStatus: SubmissionStatus.CHANGES_REQUESTED,
                    remarks: 'Please upload a clearer scan showing event date.',
                    isAdminOverride: false,
                    overrideReason: null,
                    reviewedAt: new Date().toISOString(),
                    reviewer: { id: 'coord-1', fullName: 'Prof. Sen', email: 'sen@college.edu' },
                  },
                ],
          statusHistory: [],
        });
      }
      return jsonResponse({});
    });

    setActor(RoleCode.STUDENT, 'u-stu');
    const { unmount } = renderWithQuery(<SubmissionDetailView submissionId="sub-1" />);

    expect(await screen.findByText(/requires at least one certificate upload/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();
    unmount();

    mode = 'changes-with-cert';
    renderWithQuery(<SubmissionDetailView submissionId="sub-1" />);

    const banner = await screen.findByRole('status');
    expect(
      within(banner).getByText('Please upload a clearer scan showing event date.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Late Submission')).toBeInTheDocument();

    const resubmitBtn = screen.getByRole('button', { name: 'Resubmit' });
    expect(resubmitBtn).toBeEnabled();
    await user.click(resubmitBtn);
    await user.click(screen.getByRole('button', { name: 'Resubmit Now' }));

    await waitFor(() => {
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) => String(url).endsWith('/submissions/sub-1/submit') && init?.method === 'POST',
        ),
      ).toBe(true);
    });
  });

  it('shows waiting for coordinator approval status when achievement is SUBMITTED', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/achievement-categories')) {
        return jsonResponse([], { page: 1, limit: 50, total: 0, totalPages: 1 });
      }
      if (url.endsWith('/submissions/sub-pending')) {
        return jsonResponse({
          id: 'sub-pending',
          eventName: 'IEEE Tech Symposium',
          organizerName: 'IEEE Student Branch',
          level: AchievementLevel.NATIONAL,
          achievementDate: '2026-11-02T00:00:00.000Z',
          positionOrAward: 'Participant',
          description: 'Presented paper.',
          status: SubmissionStatus.SUBMITTED,
          isLate: false,
          submissionVersion: 1,
          submittedAt: new Date().toISOString(),
          lastReviewedAt: null,
          createdAt: new Date().toISOString(),
          student: {
            id: 'stu-1',
            enrollmentNumber: '2026CSE001',
            user: { id: 'u-stu', fullName: 'Aarav Sharma', email: 'aarav@college.edu' },
          },
          category: {
            id: 'cat-1',
            code: 'HACK',
            name: 'Hackathon',
            requiresCertificate: true,
            maxPoints: 100,
          },
          semester: {
            id: 'sem-1',
            number: 1,
            name: 'Odd Semester 2026',
            status: SemesterStatus.ACTIVE,
            submissionDeadline: '2026-12-28T00:00:00.000Z',
            allowLateSubmissions: true,
            lateSubmissionUntil: '2026-12-31T00:00:00.000Z',
          },
          enrollment: {
            id: 'enr-1',
            branch: {
              id: 'b-1',
              code: 'CSE',
              name: 'Computer Science',
              program: {
                id: 'p-1',
                code: 'BTECH',
                name: 'B.Tech',
                department: { id: 'd-1', code: 'CSE', name: 'CSE Dept' },
              },
            },
            academicYear: { id: 'ay-1', label: '2026-2027' },
            section: { id: 's-1', name: 'A' },
          },
          _count: { certificates: 1, reviews: 0 },
          achievement: null,
          certificates: [],
          reviews: [],
          statusHistory: [],
        });
      }
      return jsonResponse({});
    });

    setActor(RoleCode.STUDENT, 'u-stu');
    renderWithQuery(<SubmissionDetailView submissionId="sub-pending" />);

    expect(
      await screen.findByText('Pending — Waiting for Coordinator Approval'),
    ).toBeInTheDocument();
    expect(screen.getByText('Pending • Waiting for Coordinator Approval')).toBeInTheDocument();
  });
});
