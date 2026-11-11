import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ReceiptFormView } from "@/components/app/receipt-form";
import { PageHeader } from "@/components/ui/page";
import { emptyReceiptForm } from "@/lib/warehouse";
import { requirePermission } from "@/server/auth";

export const metadata = { title: "Receive cargo" };

export default async function NewReceiptPage() {
  const auth = await requirePermission("booking.create");
  return (
    <>
      <PageHeader back={<Link href="/app/warehouse" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Warehouse</Link>} title="Receive cargo" />
      <ReceiptFormView initial={emptyReceiptForm(auth.name)} receiptId={null} />
    </>
  );
}
