import { Plus, Warehouse } from "lucide-react";
import Link from "next/link";
import { ConsolidateBar } from "@/components/app/consolidate-bar";
import { ReceiptStatusBadge } from "@/components/app/receipt-status";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { formatReceiptNo, RECEIPT_STATUS_LABELS, RECEIPT_STATUSES, type ReceiptStatus } from "@/lib/warehouse";
import { requirePermission } from "@/server/auth";
import { formatShipmentNo } from "@/server/shared";
import { listReceipts, receiptCounts, receiptTotals } from "@/server/warehouse";

export const metadata = { title: "Warehouse" };

export default async function WarehousePage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const { status, q } = await searchParams;
  const auth = await requirePermission("booking.view");
  // On hand is what people look at most, so it's the default; "all" shows everything.
  const tab: ReceiptStatus | "all" = status === "all" ? "all" : (RECEIPT_STATUSES as readonly string[]).includes(status ?? "") ? (status as ReceiptStatus) : "ON_HAND";
  const search = q?.trim().slice(0, 80) || undefined;
  const { rows, counts } = await withTenant(auth.tenantId, async (tx) => ({ rows: await listReceipts(tx, { status: tab === "all" ? undefined : tab, q: search }), counts: await receiptCounts(tx) }));
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const pill = "rounded-full px-3 py-1.5 text-sm font-medium transition-colors";
  const canWrite = auth.permissions.has("booking.create");
  const selectable = canWrite && rows.some((r) => r.status === "ON_HAND");

  return (
    <>
      <PageHeader title="Warehouse" description="Cargo received before it ships. Put several receipts on one shipment to consolidate." actions={canWrite ? <ButtonLink href="/app/warehouse/new"><Plus className="size-4" aria-hidden />Receive cargo</ButtonLink> : undefined} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Filter by status">
          {RECEIPT_STATUSES.map((s) => (
            <Link key={s} href={`/app/warehouse?status=${s}`} aria-current={tab === s ? "page" : undefined} className={cn(pill, tab === s ? "bg-brand-600 text-white" : "bg-line/70 text-muted hover:text-ink")}>{RECEIPT_STATUS_LABELS[s]} ({counts[s]})</Link>
          ))}
          <Link href="/app/warehouse?status=all" aria-current={tab === "all" ? "page" : undefined} className={cn(pill, tab === "all" ? "bg-brand-600 text-white" : "bg-line/70 text-muted hover:text-ink")}>All ({total})</Link>
        </nav>
        <form className="flex gap-2" role="search">
          <input type="hidden" name="status" value={tab} />
          <input name="q" defaultValue={search} placeholder="Search receipt no., customer, tracking…" aria-label="Search receipts" className="h-9 w-64 rounded-md border border-line bg-white px-3 text-sm" />
          <button className="h-9 rounded-md border border-line bg-white px-3 text-sm font-medium hover:bg-line/50">Search</button>
        </form>
      </div>
      {selectable && <div className="mb-3"><ConsolidateBar /></div>}
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={Warehouse} title={search ? "No receipts match that search" : tab === "ON_HAND" ? "Nothing on hand" : "No receipts here"} description={search ? "Try a receipt number, customer name, tracking number or destination." : "When cargo arrives at your warehouse, press Receive cargo to log it and print a receipt."} />
        ) : (
          <Table>
            <thead><tr>{selectable && <Th className="w-10"><span className="sr-only">Select</span></Th>}<Th>Receipt</Th><Th>From</Th><Th>Going to</Th><Th>Cargo</Th><Th>Location</Th><Th>Status</Th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const t = receiptTotals(r.packages);
                const from = (r.shipper as { name?: string }).name ?? "";
                return (
                  <Tr key={r.id}>
                    {selectable && <Td>{r.status === "ON_HAND" && <input type="checkbox" name="receiptId" value={r.id} form="consolidate" aria-label={`Select ${formatReceiptNo(r.receiptNo)}`} className="size-4 accent-brand-600" />}</Td>}
                    <Td><Link className="font-medium text-brand-700 hover:underline" href={`/app/warehouse/${r.id}`}>{formatReceiptNo(r.receiptNo)}</Link><span className="block text-xs text-muted">{formatDate(r.receivedAt)}</span></Td>
                    <Td>{from}</Td>
                    <Td className="text-muted">{r.destination || "—"}</Td>
                    <Td>{t.pieces} pcs{t.grossKg ? ` · ${t.grossKg} kg` : ""}{t.cbm ? ` · ${t.cbm} m³` : ""}</Td>
                    <Td className="text-muted">{r.location || "—"}</Td>
                    <Td>
                      <ReceiptStatusBadge status={r.status} />
                      {r.shipment && <Link href={`/app/shipments/${r.shipment.id}`} className="ml-2 text-xs text-brand-700 hover:underline">{formatShipmentNo(r.shipment.shipmentNo)}</Link>}
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
