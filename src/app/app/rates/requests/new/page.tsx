import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { RateRequestForm, type RequestPrefill } from "@/components/app/rate-request-form";
import { PageHeader } from "@/components/ui/page";
import { withTenant } from "@/db";
import { addDays } from "@/lib/freight-billing";
import { isShipmentMode, dayString } from "@/lib/shipment";
import { localDateString } from "@/lib/tz";
import { requirePermission } from "@/server/auth";

export const metadata = { title: "New rate request" };

type SP = { inquiry?: string; mode?: string; from?: string; to?: string; equipment?: string };

export default async function NewRateRequestPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const auth = await requirePermission("rates.manage");
  const { carriers, inq } = await withTenant(auth, async (tx) => ({
    carriers: await tx.carrier.findMany({ where: { active: true, email: { not: null } }, orderBy: { name: "asc" } }),
    inq: sp.inquiry && /^[0-9a-f-]{36}$/i.test(sp.inquiry) ? await tx.inquiry.findUnique({ where: { id: sp.inquiry } }) : null,
  }));
  const today = localDateString(new Date(), auth.tenant.timeZone);
  const mode = isShipmentMode(sp.mode) ? sp.mode : inq && isShipmentMode(inq.mode) ? inq.mode : "";
  const initial: RequestPrefill = {
    mode,
    origin: sp.from ?? inq?.origin ?? "",
    destination: sp.to ?? inq?.destination ?? "",
    cargo: inq?.cargo ?? "",
    equipment: sp.equipment ?? "",
    quantity: "",
    weightKg: inq?.weightKg ? String(inq.weightKg) : "",
    volumeCbm: "",
    readyOn: dayString(inq?.readyOn),
    replyBy: addDays(today, 2),
    notes: "",
    inquiryId: inq?.id ?? null,
  };
  return (
    <>
      <PageHeader back={<Link href="/app/rates/requests" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Rate requests</Link>} title="Ask carriers for a price" description={inq ? `For inquiry from ${inq.name}` : undefined} />
      <RateRequestForm initial={initial} carriers={carriers.map((c) => ({ id: c.id, name: c.name, email: c.email!, mode: c.mode }))} />
    </>
  );
}
