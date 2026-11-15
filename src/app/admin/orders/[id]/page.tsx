import { notFound } from "next/navigation";
import { db } from "@/server/db";
import { getOrderDetail } from "@/server/queries/orders";
import { addDays, istDay } from "@/server/domain/dates";
import { OrderView } from "@/components/orders/order-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const o = await db.order.findUnique({ where: { id: (await params).id }, select: { number: true } });
  return { title: o?.number ?? "Order" };
}

export default async function AdminOrder({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [order, transporters] = await Promise.all([
    getOrderDetail({ role: "ADMIN" }, id),
    db.transporter.findMany({ where: { isActive: true }, select: { id: true, name: true, defaultVehicleNo: true }, orderBy: { name: "asc" } }),
  ]);
  if (!order) notFound();
  const today = istDay();
  return <OrderView order={order} role="ADMIN" transporters={transporters} today={today} tomorrow={addDays(today, 1)} backHref="/admin/orders" />;
}
