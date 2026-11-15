import { notFound } from "next/navigation";
import { requireClientPage } from "@/server/auth/session";
import { getOrderDetail } from "@/server/queries/orders";
import { addDays, istDay } from "@/server/domain/dates";
import { OrderView } from "@/components/orders/order-view";
import { LinkButton } from "@/components/ui/button";

export const metadata = { title: "Order" };

export default async function ClientOrder({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireClientPage();
  const { id } = await params;
  const order = await getOrderDetail({ role: "CLIENT", clientId: user.client.id }, id);
  if (!order) notFound();
  const today = istDay();
  return (
    <>
      <OrderView order={order} role="CLIENT" today={today} tomorrow={addDays(today, 1)} backHref="/portal/orders" />
      <div className="mt-8 border-t border-line pt-6">
        <LinkButton href={`/portal/order?from=${order.id}`} variant="secondary">
          Order these quantities again
        </LinkButton>
      </div>
    </>
  );
}
