import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ReceiptFormView } from "@/components/app/receipt-form";
import { PageHeader } from "@/components/ui/page";
import { withTenant } from "@/db";
import { formatReceiptNo, formFromReceipt } from "@/lib/warehouse";
import { requirePermission } from "@/server/auth";

export const metadata = { title: "Edit receipt" };

export default async function EditReceiptPage({ params }: PageProps<"/app/warehouse/[id]/edit">) {
  const auth = await requirePermission("booking.create");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await withTenant(auth.tenantId, (tx) => tx.warehouseReceipt.findUnique({ where: { id } }));
  if (!r) notFound();
  if (r.status !== "ON_HAND") redirect(`/app/warehouse/${r.id}`);
  const no = formatReceiptNo(r.receiptNo);
  return (
    <>
      <PageHeader back={<Link href={`/app/warehouse/${r.id}`} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />{no}</Link>} title={`Edit ${no}`} />
      <ReceiptFormView initial={formFromReceipt(r)} receiptId={r.id} />
    </>
  );
}
