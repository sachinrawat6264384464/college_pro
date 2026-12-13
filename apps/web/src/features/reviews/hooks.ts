'use client';

import type { SubmissionStatus } from '@cms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { reviewsApi, type ReviewQueueQueryParams } from '@/features/reviews/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { toast } from '@/stores/toast-store';

export const REVIEW_QUERY_KEYS = {
  queue: (params: Record<string, unknown>) => ['reviews', 'queue', params] as const,
  detail: (id: string) => ['reviews', 'detail', id] as const,
};

export function useReviewQueueQuery(params: ReviewQueueQueryParams = {}) {
  return useQuery({
    queryKey: REVIEW_QUERY_KEYS.queue(params as Record<string, unknown>),
    queryFn: () => reviewsApi.listQueue(params),
  });
}

export function useReviewDetailQuery(submissionId: string) {
  return useQuery({
    queryKey: REVIEW_QUERY_KEYS.detail(submissionId),
    queryFn: () => reviewsApi.getDetail(submissionId),
    enabled: Boolean(submissionId),
  });
}

export function useReviewMutations(submissionId: string) {
  const qc = useQueryClient();

  const invalidateAll = () => {
    void qc.invalidateQueries({ queryKey: ['reviews'] });
    void qc.invalidateQueries({ queryKey: ['submissions'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: REVIEW_QUERY_KEYS.detail(submissionId) });
  };

  return {
    startReview: useMutation({
      mutationFn: () => reviewsApi.startReview(submissionId),
      onSuccess: () => {
        toast.info('Review started', 'Submission status changed to UNDER_REVIEW.');
        invalidateAll();
      },
      onError: (err) => {
        toast.error('Unable to start review', getFriendlyErrorMessage(err));
        invalidateAll();
      },
    }),
    approve: useMutation({
      mutationFn: (remarks?: string) => reviewsApi.approve(submissionId, remarks),
      onSuccess: () => {
        toast.success('Submission approved', 'Certificates verified and student notified.');
        invalidateAll();
      },
      onError: (err) => {
        toast.error('Unable to approve submission', getFriendlyErrorMessage(err));
        invalidateAll();
      },
    }),
    reject: useMutation({
      mutationFn: (remarks: string) => reviewsApi.reject(submissionId, remarks),
      onSuccess: () => {
        toast.success('Submission rejected', 'Decision recorded in audit history.');
        invalidateAll();
      },
      onError: (err) => {
        toast.error('Unable to reject submission', getFriendlyErrorMessage(err));
        invalidateAll();
      },
    }),
    requestCorrection: useMutation({
      mutationFn: (remarks: string) => reviewsApi.requestCorrection(submissionId, remarks),
      onSuccess: () => {
        toast.info(
          'Correction requested',
          'Student has been notified and can now edit and resubmit.',
        );
        invalidateAll();
      },
      onError: (err) => {
        toast.error('Unable to request correction', getFriendlyErrorMessage(err));
        invalidateAll();
      },
    }),
    override: useMutation({
      mutationFn: (payload: {
        decision:
          | SubmissionStatus.APPROVED
          | SubmissionStatus.REJECTED
          | SubmissionStatus.CHANGES_REQUESTED;
        overrideReason: string;
        remarks?: string;
      }) => reviewsApi.override(submissionId, payload),
      onSuccess: () => {
        toast.success(
          'Administrative override recorded',
          'Override decision and reason written to immutable audit trail.',
        );
        invalidateAll();
      },
      onError: (err) => {
        toast.error('Unable to record override', getFriendlyErrorMessage(err));
        invalidateAll();
      },
    }),
  };
}
