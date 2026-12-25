import type { Metadata } from "next";
import { SenderDashboardClient } from "@/components/SenderDashboardClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Session",
  robots: { index: false, follow: false, noarchive: true },
};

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
