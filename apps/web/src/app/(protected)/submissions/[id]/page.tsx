import { SubmissionDetailView } from '@/features/achievements/components/submission-detail-view';

export default async function SubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return <SubmissionDetailView submissionId={id} />;
}
