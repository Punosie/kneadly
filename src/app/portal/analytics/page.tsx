import { requireClientPage } from "@/server/auth/session";
import { analytics } from "@/server/queries/insights";
import { PageHeader } from "@/components/ui/misc";
import { AnalyticsView, RangeTabs } from "@/components/analytics/analytics-view";

export const metadata = { title: "Analytics" };

export default async function ClientAnalytics({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const user = await requireClientPage();
  const sp = await searchParams;
  const days = [14, 30, 60].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const data = await analytics({ clientId: user.client.id }, days);
  return (
    <>
      <PageHeader title="Analytics" subtitle="What your branches order and spend, and how reliably it arrives." actions={<RangeTabs days={days} base="/portal/analytics" />} />
      <AnalyticsView data={data} scope="client" />
    </>
  );
}
