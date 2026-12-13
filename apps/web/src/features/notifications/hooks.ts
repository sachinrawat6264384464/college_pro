'use client';

import type { AnnouncementStatus, NotificationPriority, NotificationType } from '@cms/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { announcementsApi, notificationsApi } from '@/features/notifications/api';
import { getFriendlyErrorMessage } from '@/lib/api-error';
import { toast } from '@/stores/toast-store';

export const NOTIFICATION_QUERY_KEYS = {
  list: (params: Record<string, unknown>) => ['notifications', 'list', params] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  preferences: ['notifications', 'preferences'] as const,
  announcements: (params: Record<string, unknown>) => ['announcements', 'list', params] as const,
  announcementDetail: (id: string) => ['announcements', 'detail', id] as const,
};

export function useNotificationsListQuery(
  params: {
    page?: number;
    limit?: number;
    search?: string;
    isRead?: boolean;
    type?: NotificationType;
    priority?: NotificationPriority;
    includeExpired?: boolean;
    includeArchived?: boolean;
    sortBy?: 'createdAt' | 'priority';
    sortOrder?: 'asc' | 'desc';
  } = {},
  enabled = true,
) {
  return useQuery({
    queryKey: NOTIFICATION_QUERY_KEYS.list(params),
    queryFn: () => notificationsApi.list(params),
    enabled,
  });
}

export function useNotificationPreferencesQuery() {
  return useQuery({
    queryKey: NOTIFICATION_QUERY_KEYS.preferences,
    queryFn: () => notificationsApi.getMyPreferences(),
  });
}

export function useNotificationMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  return {
    markAsRead: useMutation({
      mutationFn: notificationsApi.markAsRead,
      onSuccess: invalidate,
      onError: (err) => toast.error('Unable to mark read', getFriendlyErrorMessage(err)),
    }),
    markAllAsRead: useMutation({
      mutationFn: notificationsApi.markAllAsRead,
      onSuccess: (res) => {
        toast.success('All notifications marked as read', `${res.updatedCount} item(s) updated.`);
        invalidate();
      },
      onError: (err) => toast.error('Unable to mark all read', getFriendlyErrorMessage(err)),
    }),
    deleteNotification: useMutation({
      mutationFn: notificationsApi.deleteNotification,
      onSuccess: () => {
        toast.success('Notification archived');
        invalidate();
      },
      onError: (err) => toast.error('Unable to archive notification', getFriendlyErrorMessage(err)),
    }),
    updatePreferences: useMutation({
      mutationFn: notificationsApi.updateMyPreferences,
      onSuccess: () => {
        toast.success('Notification preferences saved');
        void qc.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.preferences });
      },
      onError: (err) => toast.error('Unable to update preferences', getFriendlyErrorMessage(err)),
    }),
    dispatchReminders: useMutation({
      mutationFn: notificationsApi.dispatchDeadlineReminders,
      onSuccess: (res) => {
        toast.success(
          'Deadline reminders dispatched',
          `${res.semestersProcessed} semester(s), ${res.recipientsNotified} recipient(s) notified.`,
        );
        invalidate();
      },
      onError: (err) => toast.error('Reminder dispatch failed', getFriendlyErrorMessage(err)),
    }),
  };
}

export function useAnnouncementsListQuery(
  params: {
    page?: number;
    limit?: number;
    search?: string;
    status?: AnnouncementStatus;
    departmentId?: string;
    category?: string;
    priority?: NotificationPriority;
    unreadOnly?: boolean;
    includeManageView?: boolean;
    sortBy?: 'publishedAt' | 'createdAt' | 'priority';
    sortOrder?: 'asc' | 'desc';
  } = {},
) {
  return useQuery({
    queryKey: NOTIFICATION_QUERY_KEYS.announcements(params),
    queryFn: () => announcementsApi.list(params),
  });
}

export function useAnnouncementDetailQuery(id: string) {
  return useQuery({
    queryKey: NOTIFICATION_QUERY_KEYS.announcementDetail(id),
    queryFn: () => announcementsApi.getById(id),
    enabled: Boolean(id),
  });
}

export function useAnnouncementMutations(announcementId?: string) {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['announcements'] });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
    if (announcementId) {
      void qc.invalidateQueries({
        queryKey: NOTIFICATION_QUERY_KEYS.announcementDetail(announcementId),
      });
    }
  };

  return {
    createAnnouncement: useMutation({
      mutationFn: announcementsApi.create,
      onSuccess: (created) => {
        toast.success(`Announcement saved (${created.status})`);
        invalidate();
      },
      onError: (err) => toast.error('Unable to save announcement', getFriendlyErrorMessage(err)),
    }),
    updateAnnouncement: useMutation({
      mutationFn: ({
        id,
        payload,
      }: {
        id: string;
        payload: Parameters<typeof announcementsApi.update>[1];
      }) => announcementsApi.update(id, payload),
      onSuccess: () => {
        toast.success('Announcement updated');
        invalidate();
      },
      onError: (err) => toast.error('Unable to update announcement', getFriendlyErrorMessage(err)),
    }),
    publishAnnouncement: useMutation({
      mutationFn: ({ id, scheduledFor }: { id: string; scheduledFor?: string }) =>
        announcementsApi.publish(id, scheduledFor),
      onSuccess: (res) => {
        toast.success(
          res.status === 'SCHEDULED' ? 'Announcement scheduled' : 'Announcement published',
        );
        invalidate();
      },
      onError: (err) => toast.error('Unable to publish announcement', getFriendlyErrorMessage(err)),
    }),
    archiveAnnouncement: useMutation({
      mutationFn: announcementsApi.archive,
      onSuccess: () => {
        toast.success('Announcement archived');
        invalidate();
      },
      onError: (err) => toast.error('Unable to archive announcement', getFriendlyErrorMessage(err)),
    }),
    markRead: useMutation({
      mutationFn: announcementsApi.markRead,
      onSuccess: invalidate,
    }),
  };
}
