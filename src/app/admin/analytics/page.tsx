import { analytics } from "@/server/queries/insights";
import { PageHeader } from "@/components/ui/misc";
import { AnalyticsView, RangeTabs } from "@/components/analytics/analytics-view";

export const metadata = { title: "Analytics" };

export default async function AdminAnalytics({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const sp = await searchParams;
  const days = [14, 30, 60].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const data = await analytics({}, days);
  return (
    <>
      <PageHeader title="Analytics" subtitle="Orders, collections and how much of what was ordered the kitchen confirmed." actions={<RangeTabs days={days} base="/admin/analytics" />} />
      <AnalyticsView data={data} scope="bakery" />
    </>
  );
}
