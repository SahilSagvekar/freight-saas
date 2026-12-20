import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RateFormView } from "@/components/app/rate-form";
import { PageHeader } from "@/components/ui/page";
import { withTenant } from "@/db";
import { rateFormFrom } from "@/lib/rate-form";
import { requirePermission } from "@/server/auth";
import { listCarriers } from "@/server/rates";

export const metadata = { title: "Edit rate" };

export default async function EditRatePage({ params }: PageProps<"/app/rates/[id]">) {
  const auth = await requirePermission("rates.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(auth, async (tx) => ({ rate: await tx.rate.findUnique({ where: { id } }), carriers: await listCarriers(tx) }));
  if (!data.rate) notFound();
  const carriers = data.carriers.filter((c) => c.active || c.id === data.rate!.carrierId).map((c) => ({ id: c.id, name: c.name }));
  return (
    <>
      <PageHeader back={<Link href="/app/rates" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />All rates</Link>} title={`${data.rate.origin} → ${data.rate.destination}`} description={`${data.rate.equipment}`} />
      <RateFormView initial={rateFormFrom(data.rate)} rateId={data.rate.id} currency={data.rate.currency} carriers={carriers} />
    </>
  );
}
