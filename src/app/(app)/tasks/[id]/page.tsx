import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function TaskOverviewRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = await params;
  redirect(`/tasks/${resolvedParams.id}/draft`);
}
