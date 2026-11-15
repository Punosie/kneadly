"use server";
import { z } from "zod";
import { action } from "@/server/action";

export const markNotificationsRead = action(
  "notifications.read",
  { access: "ANY", schema: z.object({ ids: z.array(z.string()).max(200).optional() }), refresh: false },
  async ({ ids }, { tx, user }) => {
    const where =
      user.role === "ADMIN"
        ? { audience: "ADMIN" as const, readAt: null }
        : { audience: "USER" as const, userId: user.id, readAt: null };
    const r = await tx.notification.updateMany({ where: { ...where, ...(ids ? { id: { in: ids } } : {}) }, data: { readAt: new Date() } });
    return { count: r.count };
  },
);
