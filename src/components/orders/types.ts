import type { OrderDetail } from "@/server/queries/orders";

export type Role = "ADMIN" | "CLIENT";
export type Detail = OrderDetail;
export type DetailPo = OrderDetail["purchaseOrders"][number];

export interface TransporterOption {
  id: string;
  name: string;
  defaultVehicleNo: string | null;
}
