import "server-only";
import { Resend } from "resend";
import { db } from "../db";
import { log } from "../log";

let resend: Resend | null | undefined;
function client(): Resend | null {
  if (resend === undefined) resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
  return resend;
}

export function appUrl(path = ""): string {
  return `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}${path}`;
}

/** Seed accounts use the reserved ".demo" domain; we never try to deliver to them. */
function undeliverable(to: string): string | null {
  if (/\.(demo|test|example|invalid|localhost)$/i.test(to.split("@")[1] ?? "")) return "Demo address; not delivered.";
  return null;
}

/**
 * Sends an email through Resend and records it in the Outbox (EmailLog).
 * Never throws: a failed email must never break a business action.
 */
export async function sendEmail(msg: { to: string; subject: string; html: string; template: string }): Promise<void> {
  const base = { to: msg.to, subject: msg.subject, html: msg.html, template: msg.template };
  try {
    const skip = undeliverable(msg.to) ?? (client() ? null : "RESEND_API_KEY not set; saved to Outbox only.");
    if (skip) {
      await db.emailLog.create({ data: { ...base, status: "SKIPPED", error: skip } });
      log.debug({ to: msg.to, template: msg.template }, `email skipped: ${skip}`);
      return;
    }
    const { data, error } = await client()!.emails.send({
      from: process.env.EMAIL_FROM || "Wise Knead Bakes <onboarding@resend.dev>",
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
    });
    if (error) {
      await db.emailLog.create({ data: { ...base, status: "FAILED", error: `${error.name}: ${error.message}` } });
      log.warn({ to: msg.to, template: msg.template, error }, "email rejected by Resend");
      return;
    }
    await db.emailLog.create({ data: { ...base, status: "SENT", providerId: data?.id ?? null } });
    log.info({ to: msg.to, template: msg.template, id: data?.id }, "email sent");
  } catch (err) {
    log.error({ err, to: msg.to, template: msg.template }, "email send crashed");
    await db.emailLog
      .create({ data: { ...base, status: "FAILED", error: String(err instanceof Error ? err.message : err) } })
      .catch(() => undefined);
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Simple, robust HTML email in the Wise Knead Bakes style. `paragraphs` are plain text. */
export function emailHtml(opts: { heading: string; paragraphs: string[]; cta?: { label: string; href: string }; footnote?: string }): string {
  const ps = opts.paragraphs
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#17213A">${esc(p)}</p>`)
    .join("");
  const cta = opts.cta
    ? `<p style="margin:22px 0"><a href="${esc(opts.cta.href)}" style="display:inline-block;background:#1F4799;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;font-size:15px">${esc(opts.cta.label)}</a></p>
       <p style="margin:0 0 14px;font-size:12px;color:#4A556E;word-break:break-all">Or paste this link into your browser: ${esc(opts.cta.href)}</p>`
    : "";
  const foot = opts.footnote ? `<p style="margin:18px 0 0;font-size:12px;color:#4A556E">${esc(opts.footnote)}</p>` : "";
  return `<!doctype html><html><body style="margin:0;background:#F3F5F9;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;border:1px solid #DCE1EA">
  <tr><td style="background:#1F4799;border-radius:12px 12px 0 0;padding:16px 24px;color:#fff;font-weight:700;font-size:16px">Wise Knead Bakes</td></tr>
  <tr><td style="padding:26px 24px">
  <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:#17213A">${esc(opts.heading)}</h1>${ps}${cta}${foot}
  </td></tr></table>
  <p style="font-size:11px;color:#7C869B;margin:14px 0 0">Wise Knead Bakes Private Limited, Bengaluru</p>
  </td></tr></table></body></html>`;
}
