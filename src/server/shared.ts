import { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/db";
import { DEFAULT_OVERSELL_PERCENT } from "@/lib/domain";

/** Next per-tenant sequence value. The upsert locks the counter row, so concurrent callers never collide. */
export async function nextNumber(tx: Tx, tenantId: string, key: "booking" | "invoice" | "voyage" | "inquiry" | "shipment" | "quote" | "freight_invoice" | "warehouse_receipt" | "rate_request"): Promise<number> {
  // Raw on purpose: Prisma's upsert is not always a single atomic INSERT ... ON CONFLICT.
  const [row] = await tx.$queryRaw<{ value: number }[]>`
    insert into counters (tenant_id, key, value) values (${tenantId}::uuid, ${key}, 1)
    on conflict (tenant_id, key) do update set value = counters.value + 1
    returning value`;
  return row.value;
}

export async function audit(
  tx: Tx,
  entry: {
    tenantId: string;
    actorId: string | null;
    action: string;
    entity: string;
    entityId?: string;
    before?: unknown;
    after?: unknown;
  },
) {
  const json = (v: unknown) => (v == null ? Prisma.DbNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));
  await tx.auditLog.create({
    data: {
      tenantId: entry.tenantId,
      actorId: entry.actorId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      before: json(entry.before),
      after: json(entry.after),
    },
  });
}

export type TenantConfig = {
  oversellPercent: number;
  bookingPrefix: string;
  invoicePrefix: string;
  /** Whether the public /book/<slug> page is switched on. */
  publicBookingEnabled: boolean;
  /** Whether the website inquiry form at /inquire/<slug> is switched on. */
  inquiryEnabled: boolean;
  /** Comma-separated addresses told about each new inquiry. */
  inquiryNotify: string;
  /** What the visitor sees after sending the form. */
  inquiryThanks: string;
  /** Freight documents, quotes and invoices. */
  company: { address: string; phone: string; email: string; taxId: string };
  /** Printed at the foot of the Bill of Lading and other documents. */
  documentTerms: string;
  /** Default tax on quotes and invoices, in basis points (1200 = 12%). */
  freightTaxBp: number;
  quoteValidDays: number;
  invoiceDueDays: number;
  invoiceNote: string;
  /** Added to the buy rate to get the sell price in instant quotes, in basis points (1500 = 15%). */
  defaultMarkupBp: number;
  /** Quotes with a lower gross margin can't be sent. 0 turns the check off. */
  minMarginBp: number;
  /** Customer portal at /portal/<slug>. */
  portalEnabled: boolean;
  /** Whether portal customers can get instant prices from your rates. */
  portalShowPrices: boolean;
  /** Public freight cost calculator at /calculate/<slug>. */
  calculatorEnabled: boolean;
  /** Whether customer emails sent to the workspace's own address become inquiries. */
  emailIntakeEnabled: boolean;
  /** Container/AWB tracking subscriptions included per calendar month before overage. */
  trackingMonthlyLimit: number;
};

export async function getTenantConfig(tx: Tx): Promise<TenantConfig> {
  const rows = await tx.tenantSetting.findMany();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const num = (key: string, fallback: number) => {
    const v = map.get(key);
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  };
  const str = (key: string, fallback: string) => {
    const v = map.get(key);
    return typeof v === "string" ? v : fallback;
  };
  return {
    oversellPercent: num("oversellPercent", DEFAULT_OVERSELL_PERCENT),
    bookingPrefix: str("bookingPrefix", "BK-"),
    invoicePrefix: str("invoicePrefix", "INV-"),
    publicBookingEnabled: map.get("publicBookingEnabled") === true,
    inquiryEnabled: map.get("inquiryEnabled") === true,
    inquiryNotify: str("inquiryNotify", ""),
    inquiryThanks: str("inquiryThanks", "Thank you. We have your request and will get back to you soon."),
    company: { address: str("docCompanyAddress", ""), phone: str("docCompanyPhone", ""), email: str("docCompanyEmail", ""), taxId: str("docCompanyTaxId", "") },
    documentTerms: str("docTerms", ""),
    freightTaxBp: num("freightTaxBp", 0),
    quoteValidDays: num("quoteValidDays", 14),
    invoiceDueDays: num("invoiceDueDays", 14),
    invoiceNote: str("invoiceNote", ""),
    defaultMarkupBp: num("defaultMarkupBp", 1500),
    minMarginBp: num("minMarginBp", 0),
    portalEnabled: map.get("portalEnabled") === true,
    portalShowPrices: map.get("portalShowPrices") === true,
    calculatorEnabled: map.get("calculatorEnabled") === true,
    emailIntakeEnabled: map.get("emailIntakeEnabled") === true,
    trackingMonthlyLimit: num("trackingMonthlyLimit", 20),
  };
}

export async function setTenantSetting(tx: Tx, tenantId: string, key: string, value: unknown) {
  const json = value as Prisma.InputJsonValue;
  await tx.tenantSetting.upsert({
    where: { tenantId_key: { tenantId, key } },
    create: { tenantId, key, value: json },
    update: { value: json },
  });
}

export const formatBookingNo = (config: TenantConfig, n: number) => `${config.bookingPrefix}${String(n).padStart(5, "0")}`;
export const formatInquiryNo = (n: number) => `INQ-${String(n).padStart(5, "0")}`;
export const formatShipmentNo = (n: number) => `SH-${String(n).padStart(5, "0")}`;
export const formatQuoteNo = (n: number) => `Q-${String(n).padStart(5, "0")}`;
export const formatRateRequestNo = (n: number) => `RFQ-${String(n).padStart(5, "0")}`;
export const formatFreightInvoiceNo = (n: number) => `FI-${String(n).padStart(5, "0")}`;
export const formatInvoiceNo = (config: TenantConfig, n: number) => `${config.invoicePrefix}${String(n).padStart(5, "0")}`;
