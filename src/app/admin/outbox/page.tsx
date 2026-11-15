import { db } from "@/server/db";
import { formatDateTime } from "@/server/domain/dates";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { cn } from "@/lib/cn";
import { OutboxPreview } from "./outbox-preview";

export const metadata = { title: "Email outbox" };

export default async function Outbox() {
  const emails = await db.emailLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  const resend = Boolean(process.env.RESEND_API_KEY);
  return (
    <>
      <PageHeader
        title="Email outbox"
        subtitle={
          resend
            ? "Every email the app sends, delivered through Resend. Demo accounts (.demo addresses) are recorded here but not delivered."
            : "Email delivery is off (no RESEND_API_KEY). Emails are recorded here so nothing is lost."
        }
      />
      {emails.length === 0 ? (
        <div className="rounded-lg border border-line bg-paper">
          <EmptyState title="No emails yet" body="Invitations, order updates and reset links appear here as they are sent." />
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-paper">
          <table className="table">
            <thead>
              <tr>
                <th className="!pl-5">Sent</th>
                <th>To</th>
                <th>Subject</th>
                <th>Delivery</th>
                <th className="!pr-5" />
              </tr>
            </thead>
            <tbody>
              {emails.map((e) => (
                <tr key={e.id}>
                  <td className="!pl-5 whitespace-nowrap text-ink-3">{formatDateTime(e.createdAt)}</td>
                  <td>{e.to}</td>
                  <td className="max-w-[420px]">
                    <span className="line-clamp-1">{e.subject}</span>
                  </td>
                  <td>
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[12.5px] font-medium",
                        e.status === "SENT" ? "bg-leaf-50 text-leaf" : e.status === "FAILED" ? "bg-brick-50 text-brick" : "bg-flour text-ink-3",
                      )}
                      title={e.error ?? undefined}
                    >
                      {e.status === "SENT" ? "Delivered to Resend" : e.status === "FAILED" ? "Failed" : "Recorded only"}
                    </span>
                    {e.error && e.status === "FAILED" ? <span className="mt-1 block max-w-[280px] text-[12px] text-brick">{e.error}</span> : null}
                  </td>
                  <td className="!pr-5 text-right">
                    <OutboxPreview subject={e.subject} html={e.html} to={e.to} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
