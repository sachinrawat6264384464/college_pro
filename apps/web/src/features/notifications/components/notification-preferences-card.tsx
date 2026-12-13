'use client';

import { ErrorState, LoadingState } from '@/components/common/status-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  useNotificationMutations,
  useNotificationPreferencesQuery,
} from '@/features/notifications/hooks';
import { getFriendlyErrorMessage } from '@/lib/api-error';

export function NotificationPreferencesCard() {
  const prefsQuery = useNotificationPreferencesQuery();
  const mutations = useNotificationMutations();

  if (prefsQuery.isLoading) {
    return <LoadingState rows={4} />;
  }

  if (prefsQuery.error || !prefsQuery.data) {
    return (
      <ErrorState
        message={getFriendlyErrorMessage(prefsQuery.error, 'Unable to load notification preferences.')}
        onRetry={() => void prefsQuery.refetch()}
      />
    );
  }

  const prefs = prefsQuery.data;

  const toggle = (key: keyof typeof prefs, nextVal: boolean) => {
    mutations.updatePreferences.mutate({ [key]: nextVal });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notification Preferences</CardTitle>
        <CardDescription>
          Control optional in-app and email alerts for your account. Critical approval outcomes and
          system security notices always remain active.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="divide-y rounded-md border">
          <div className="flex items-center justify-between gap-4 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="pref-inapp" className="text-sm font-medium">
                Optional In-App Notifications
              </Label>
              <p className="text-xs text-muted-foreground">
                Controls non-mandatory updates (submissions, under review, certificates, notices).
                Mandatory approval/rejection/correction decisions remain visible even if toggled off.
              </p>
            </div>
            <Switch
              id="pref-inapp"
              checked={prefs.inAppEnabled}
              disabled={mutations.updatePreferences.isPending}
              onCheckedChange={(checked) => toggle('inAppEnabled', checked)}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="pref-email" className="text-sm font-medium">
                Workflow Email Notifications
              </Label>
              <p className="text-xs text-muted-foreground">
                Send email notifications for submission, approval, rejection, and correction events.
              </p>
            </div>
            <Switch
              id="pref-email"
              checked={prefs.emailEnabled}
              disabled={mutations.updatePreferences.isPending}
              onCheckedChange={(checked) => toggle('emailEnabled', checked)}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="pref-ann-email" className="text-sm font-medium">
                High-Priority Announcement Emails
              </Label>
              <p className="text-xs text-muted-foreground">
                Receive email copies for HIGH and CRITICAL announcements (requires Workflow Email
                enabled).
              </p>
            </div>
            <Switch
              id="pref-ann-email"
              checked={prefs.announcementEmailEnabled}
              disabled={mutations.updatePreferences.isPending || !prefs.emailEnabled}
              onCheckedChange={(checked) => toggle('announcementEmailEnabled', checked)}
            />
          </div>

          <div className="flex items-center justify-between gap-4 p-4">
            <div className="space-y-0.5">
              <Label htmlFor="pref-deadline" className="text-sm font-medium">
                Semester Deadline Reminders
              </Label>
              <p className="text-xs text-muted-foreground">
                Receive email reminders ahead of semester submission cutoffs.
              </p>
            </div>
            <Switch
              id="pref-deadline"
              checked={prefs.deadlineRemindersEnabled}
              disabled={mutations.updatePreferences.isPending || !prefs.emailEnabled}
              onCheckedChange={(checked) => toggle('deadlineRemindersEnabled', checked)}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
