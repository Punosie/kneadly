import { db } from "@/server/db";
import { PageHeader } from "@/components/ui/misc";
import { TransportersManager } from "./transporters-manager";

export const metadata = { title: "Transporters" };

export default async function Transporters() {
  const rows = await db.transporter.findMany({
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { _count: { select: { dispatches: true } } },
  });
  return (
    <>
      <PageHeader title="Transporters" subtitle="Carriers you dispatch with. Their name and vehicle print on the tax invoice." />
      <TransportersManager
        rows={rows.map((t) => ({
          id: t.id,
          name: t.name,
          contactName: t.contactName,
          phone: t.phone,
          gstin: t.gstin,
          defaultVehicleNo: t.defaultVehicleNo,
          isActive: t.isActive,
          trips: t._count.dispatches,
        }))}
      />
    </>
  );
}
