import { SenderDashboardClient } from "@/components/SenderDashboardClient";

export const dynamic = "force-dynamic";

interface SenderPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ token?: string }>;
}

export default async function SenderDashboardPage({
  params,
  searchParams,
}: SenderPageProps) {
  const { id } = await params;
  const { token } = await searchParams;

  return <SenderDashboardClient sessionId={id} senderToken={token ?? ""} />;
}
