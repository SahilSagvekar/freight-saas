import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { RateFormView } from "@/components/app/rate-form";
import { PageHeader } from "@/components/ui/page";
import { withTenant } from "@/db";
import { emptyRateForm } from "@/lib/rate-form";
import { requirePermission } from "@/server/auth";
import { listCarriers } from "@/server/rates";

export const metadata = { title: "Add rate" };

export default async function NewRatePage() {
  const auth = await requirePermission("rates.manage");
  const carriers = await withTenant(auth, (tx) => listCarriers(tx, { activeOnly: true }));
  return (
    <>
      <PageHeader back={<Link href="/app/rates" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />All rates</Link>} title="Add rate" />
      <RateFormView initial={emptyRateForm()} rateId={null} currency={auth.tenant.baseCurrency} carriers={carriers.map((c) => ({ id: c.id, name: c.name }))} />
    </>
  );
}
