import { AnnouncementDetailView } from '@/features/notifications/components/announcement-detail-view';

export default async function AnnouncementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <AnnouncementDetailView announcementId={id} />;
}
