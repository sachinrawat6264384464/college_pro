import type {
  AnnouncementStatus,
  NotificationPriority,
  NotificationType,
  PaginationMeta,
  RoleCode,
} from '@cms/shared';
import { apiFetch } from '@/lib/api-client';

function toQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const str = search.toString();
  return str ? `?${str}` : '';
}

function buildMeta(count: number): PaginationMeta {
  return { page: 1, limit: count || 10, total: count, totalPages: 1 };
}

export interface NotificationItem {
  id: string;
  notificationId: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  message: string;
  entityType: string | null;
  entityId: string | null;
  expiresAt: string | null;
  isRead: boolean;
  readAt: string | null;
  archivedAt: string | null;
  createdAt: string;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  announcementEmailEnabled: boolean;
  deadlineRemindersEnabled: boolean;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  content: string;
  category: string;
  priority: NotificationPriority;
  status: AnnouncementStatus;
  departmentId: string | null;
  targetRoles: RoleCode[];
  startsAt: string | null;
  publishedAt: string | null;
  expiresAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  isRead: boolean;
  readAt: string | null;
  department: { id: string; code: string; name: string } | null;
  createdByUser?: { id: string; fullName: string; email: string } | null;
}

export const notificationsApi = {
  async list(params: {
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
  } = {}) {
    const res = await apiFetch<NotificationItem[]>(`/notifications${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async getUnreadCount(): Promise<{ unreadCount: number }> {
    const res = await apiFetch<{ unreadCount: number }>('/notifications/unread-count');
    return res.data;
  },

  async markAsRead(id: string) {
    const res = await apiFetch<{ id: string; isRead: boolean; readAt: string }>(`/notifications/${id}/read`, {
      method: 'PATCH',
    });
    return res.data;
  },

  async markAllAsRead(): Promise<{ updatedCount: number }> {
    const res = await apiFetch<{ updatedCount: number }>('/notifications/read-all', {
      method: 'PATCH',
    });
    return res.data;
  },

  async deleteNotification(id: string) {
    const res = await apiFetch<{ message: string }>(`/notifications/${id}`, {
      method: 'DELETE',
    });
    return res.data;
  },

  async getMyPreferences(): Promise<NotificationPreferences> {
    const res = await apiFetch<NotificationPreferences>('/notification-preferences/me');
    return res.data;
  },

  async updateMyPreferences(
    payload: Partial<NotificationPreferences>,
  ): Promise<NotificationPreferences> {
    const res = await apiFetch<NotificationPreferences>('/notification-preferences/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async dispatchDeadlineReminders(withinHours: number) {
    const res = await apiFetch<{
      semestersProcessed: number;
      notificationsCreated: number;
      recipientsNotified: number;
    }>('/notifications/deadline-reminders', {
      method: 'POST',
      body: JSON.stringify({ withinHours }),
    });
    return res.data;
  },
};

export const announcementsApi = {
  async list(params: {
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
  } = {}) {
    const res = await apiFetch<AnnouncementRecord[]>(`/announcements${toQueryString(params)}`);
    return { items: res.data, meta: res.meta ?? buildMeta(res.data.length) };
  },

  async getById(id: string): Promise<AnnouncementRecord> {
    const res = await apiFetch<AnnouncementRecord>(`/announcements/${id}`);
    return res.data;
  },

  async markRead(id: string) {
    const res = await apiFetch<{ announcementId: string; isRead: boolean; readAt: string }>(
      `/announcements/${id}/read`,
      { method: 'POST' },
    );
    return res.data;
  },

  async create(payload: {
    title: string;
    content: string;
    category: string;
    priority: NotificationPriority;
    departmentId?: string | null;
    targetRoles?: RoleCode[];
    startsAt?: string;
    expiresAt?: string;
    publishNow?: boolean;
    scheduledFor?: string;
  }) {
    const res = await apiFetch<AnnouncementRecord>('/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async update(
    id: string,
    payload: {
      title?: string;
      content?: string;
      category?: string;
      priority?: NotificationPriority;
      departmentId?: string | null;
      targetRoles?: RoleCode[];
      startsAt?: string | null;
      expiresAt?: string | null;
    },
  ) {
    const res = await apiFetch<AnnouncementRecord>(`/announcements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
    return res.data;
  },

  async publish(id: string, scheduledFor?: string) {
    const res = await apiFetch<AnnouncementRecord>(`/announcements/${id}/publish`, {
      method: 'POST',
      body: JSON.stringify(scheduledFor ? { scheduledFor } : {}),
    });
    return res.data;
  },

  async archive(id: string) {
    const res = await apiFetch<AnnouncementRecord>(`/announcements/${id}/archive`, {
      method: 'POST',
    });
    return res.data;
  },
};
