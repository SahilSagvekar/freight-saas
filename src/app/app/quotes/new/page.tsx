import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { BillingFormView } from "@/components/app/billing-form";
import { PageHeader } from "@/components/ui/page";
import { withTenant } from "@/db";
import { emptyBillForm } from "@/lib/billing-form";
import { addDays } from "@/lib/freight-billing";
import { fromMinor } from "@/lib/money";
import { quoteLinesFromRate } from "@/lib/rates";
import { dayString, isShipmentMode } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { isInternal, requirePermission } from "@/server/auth";
import { markupChooser } from "@/server/pricing";
import { getTenantConfig } from "@/server/shared";

const minDay = (a: string, b: string) => (a < b ? a : b);

export const metadata = { title: "New quote" };

export default async function NewQuotePage({ searchParams }: { searchParams: Promise<{ inquiry?: string; rate?: string; qty?: string; markup?: string }> }) {
  const { inquiry, rate: rateId, qty, markup } = await searchParams;
  const auth = await requirePermission("booking.create");
  const today = localDateString(new Date(), auth.tenant.timeZone);
  const internal = isInternal(auth);
  const { config, inq, rate, markup: chosen } = await withTenant(auth, async (tx) => {
    const inq = internal && inquiry && /^[0-9a-f-]{36}$/i.test(inquiry) ? await tx.inquiry.findUnique({ where: { id: inquiry } }) : null;
    return {
    config: await getTenantConfig(tx),
    inq,
    rate: rateId && /^[0-9a-f-]{36}$/i.test(rateId) ? await tx.rate.findUnique({ where: { id: rateId }, include: { carrier: { select: { name: true } } } }) : null,
    markup: await markupChooser(tx, { office: auth.office, customerEmail: inq?.email }),
    };
  });
  // An agent can't choose the markup: at 0% the sell price would be your cost.
  const markupBp = internal && markup && /^\d{1,6}$/.test(markup) ? Number(markup) : rate ? chosen(rate).bp : 0;
  const quantity = Number(qty);
  const fromRate = rate && Number.isFinite(quantity) && quantity > 0 ? quoteLinesFromRate({ ...rate, carrierName: rate.carrier?.name }, quantity, markupBp) : null;
  const initial = emptyBillForm({
    validUntil: addDays(today, config.quoteValidDays),
    taxPercent: String(config.freightTaxBp / 100),
    ...(inq ? { customerName: inq.name, customerCompany: inq.company ?? "", customerEmail: inq.email, mode: isShipmentMode(inq.mode) ? inq.mode : "", origin: inq.origin, destination: inq.destination } : {}),
    ...(rate ? { mode: rate.mode, origin: inq?.origin || rate.origin, destination: inq?.destination || rate.destination, ...(rate.validTo ? { validUntil: minDay(addDays(today, config.quoteValidDays), dayString(rate.validTo)) } : {}) } : {}),
    ...(fromRate && rate ? { lines: fromRate.map((l, i) => ({ key: i + 1, description: l.description, quantity: String(l.quantity), unitPrice: fromMinor(l.unitPrice, rate.currency), unitCost: internal ? fromMinor(l.unitCost ?? 0, rate.currency) : "" })) } : {}),
  });
  return (
    <>
      <PageHeader back={<Link href="/app/quotes" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />All quotes</Link>} title="New quote" description={inq ? `For inquiry from ${inq.name}: ${inq.cargo}` : undefined} />
      <BillingFormView kind="quote" initial={initial} docId={null} currency={rate?.currency ?? auth.tenant.baseCurrency} links={{ inquiryId: inq?.id ?? null, rateId: rate?.id ?? null }} minMarginBp={config.minMarginBp} hideCosts={!internal} />
    </>
  );
}
