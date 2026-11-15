import "server-only";
import { chromium, type Browser } from "playwright-core";
import { log } from "../log";

const g = globalThis as unknown as { __kneadlyBrowser?: Promise<Browser> };

async function browser(): Promise<Browser> {
  if (!g.__kneadlyBrowser) {
    g.__kneadlyBrowser = chromium
      .launch({ headless: true, args: ["--disable-dev-shm-usage"] })
      .then((b) => {
        log.info("PDF renderer: Chromium started");
        b.on("disconnected", () => {
          log.warn("PDF renderer: Chromium disconnected; it will restart on the next document");
          g.__kneadlyBrowser = undefined;
        });
        return b;
      })
      .catch((err) => {
        g.__kneadlyBrowser = undefined;
        log.error({ err }, "PDF renderer: Chromium failed to start. Run `pnpm exec playwright install chromium`.");
        throw err;
      });
  }
  return g.__kneadlyBrowser;
}

/** Renders a self-contained HTML document (no network access) to an A4 PDF. */
export async function htmlToPdf(html: string): Promise<Buffer> {
  const started = performance.now();
  const b = await browser();
  const context = await b.newContext({ javaScriptEnabled: false, offline: true });
  try {
    const page = await context.newPage();
    await page.setContent(html, { waitUntil: "load", timeout: 20_000 });
    await page.emulateMedia({ media: "print" });
    const pdf = await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
    log.debug({ ms: Math.round(performance.now() - started), bytes: pdf.length }, "PDF rendered");
    return pdf;
  } finally {
    await context.close();
  }
}
