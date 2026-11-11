import { existsSync } from "node:fs";
import type { Browser } from "playwright-core";

/**
 * Turns one of the app's own print pages into a PDF, using headless Chrome on the server. The page is rendered exactly as
 * the signed-in person would see it when printing, so the PDF and the printout can never drift apart.
 *
 * Chrome is found at CHROME_PATH, then at the usual install locations, then wherever `npx playwright install chromium`
 * put it. One browser is shared and closed after a few idle minutes; at most two PDFs render at once.
 */

export class PdfError extends Error {}

const CANDIDATES = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
const IDLE_MS = 5 * 60_000;
const MAX_PARALLEL = 2;

let browser: Promise<Browser> | null = null;
let idleTimer: NodeJS.Timeout | null = null;
let running = 0;
const waiting: (() => void)[] = [];

function chromePath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  return CANDIDATES.find((p) => existsSync(p));
}

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    const { chromium } = await import("playwright-core");
    browser = chromium
      .launch({ executablePath: chromePath(), headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] })
      .catch((e: unknown) => {
        browser = null;
        console.error("pdf: could not start Chrome", e);
        throw new PdfError("PDF downloads aren't available on this server yet. Use Print and choose Save as PDF.");
      });
  }
  return browser;
}

function scheduleClose() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (running > 0 || !browser) return;
    const b = browser;
    browser = null;
    await (await b.catch(() => null))?.close().catch(() => {});
  }, IDLE_MS);
  idleTimer.unref?.();
}

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_PARALLEL) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
    scheduleClose();
  }
}

/** Where the server can reach itself. INTERNAL_URL overrides; otherwise localhost on the port Next listens on. */
export const internalBase = () => process.env.INTERNAL_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3000}`;

/**
 * Renders `path` (an app path such as /app/shipments/<id>/bol) with the caller's cookies. Returns null when the page sent
 * them somewhere else (signed out, no permission, not found), so nobody gets a PDF of an error page.
 */
export async function renderPdf(path: string, cookieHeader: string): Promise<Buffer | null> {
  return slot(async () => {
    const b = await getBrowser();
    const context = await b.newContext({ extraHTTPHeaders: { cookie: cookieHeader }, viewport: { width: 1200, height: 1600 } });
    try {
      const page = await context.newPage();
      const res = await page.goto(internalBase() + path, { waitUntil: "networkidle", timeout: 30_000 });
      if (!res || !res.ok() || new URL(page.url()).pathname !== path) return null;
      await page.emulateMedia({ media: "print" });
      return await page.pdf({ format: "A4", preferCSSPageSize: true, printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "10mm", right: "10mm" } });
    } finally {
      await context.close().catch(() => {});
    }
  });
}
