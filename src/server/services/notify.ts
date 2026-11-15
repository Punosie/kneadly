import "server-only";
import type { Tx } from "../db";
import { now } from "../domain/clock";
import type { Prisma, Role } from "@/generated/prisma/client";
import { appUrl, emailHtml, sendEmail } from "./email";

interface Note {
  type: string;
  title: string;
  body: string;
  href?: string;
}

/** In-app notification for the bakery team (+ optional email to ADMIN_NOTIFY_EMAIL after commit). */
export async function notifyAdmins(
  tx: Tx,
  note: Note,
  after?: (fn: () => Promise<unknown>) => void,
): Promise<void> {
  await tx.notification.create({ data: { audience: "ADMIN", ...note, createdAt: now() } });
  const to = process.env.ADMIN_NOTIFY_EMAIL;
  if (after && to) {
    after(() =>
      sendEmail({
        to,
        subject: note.title,
        template: note.type,
        html: emailHtml({
          heading: note.title,
          paragraphs: [note.body],
          cta: note.href ? { label: "Open in Wise Knead Bakes", href: appUrl(note.href) } : undefined,
        }),
      }),
    );
  }
}

/** In-app notification + email for every active user of a client. */
export async function notifyClient(
  tx: Tx,
  clientId: string,
  note: Note,
  after?: (fn: () => Promise<unknown>) => void,
): Promise<void> {
  const users = await tx.user.findMany({ where: { clientId, isActive: true }, select: { id: true, email: true } });
  if (users.length === 0) return;
  await tx.notification.createMany({ data: users.map((u) => ({ audience: "USER" as const, userId: u.id, ...note, createdAt: now() })) });
  if (after) {
    for (const u of users) {
      after(() =>
        sendEmail({
          to: u.email,
          subject: note.title,
          template: note.type,
          html: emailHtml({
            heading: note.title,
            paragraphs: [note.body],
            cta: note.href ? { label: "View in your account", href: appUrl(note.href) } : undefined,
          }),
        }),
      );
    }
  }
}

export async function recordEvent(
  tx: Tx,
  e: {
    entityType: "ORDER" | "PO" | "INVOICE" | "CLIENT";
    entityId: string;
    orderId?: string;
    action: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    note?: string | null;
    actor?: { id: string; name: string; role: Role } | null;
  },
): Promise<void> {
  await tx.statusEvent.create({
    data: {
      entityType: e.entityType,
      entityId: e.entityId,
      orderId: e.orderId,
      action: e.action,
      fromStatus: e.fromStatus ?? null,
      toStatus: e.toStatus ?? null,
      note: e.note ?? null,
      actorId: e.actor?.id ?? null,
      actorName: e.actor?.name ?? null,
      actorRole: e.actor?.role ?? null,
      createdAt: now(),
    },
  });
}

export async function audit(
  tx: Tx,
  actor: { id: string; email: string } | null,
  action: string,
  entityType: string,
  entityId: string | null,
  detail?: Prisma.InputJsonValue,
): Promise<void> {
  await tx.auditLog.create({
    data: { actorId: actor?.id, actorEmail: actor?.email, action, entityType, entityId, detail, createdAt: now() },
  });
}
