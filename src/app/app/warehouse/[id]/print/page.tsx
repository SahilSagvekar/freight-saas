import { notFound } from "next/navigation";
import { Box, DocToolbar, DOC_SHEET, Letterhead, PartyBlock } from "@/components/app/doc-parts";
import { withTenant } from "@/db";
import { formatDateTime } from "@/lib/format";
import { lineVolumeCbm, packageTotals, type Party } from "@/lib/shipment";
import { formatReceiptNo, receiptPackagesOf } from "@/lib/warehouse";
import { requirePermission } from "@/server/auth";
import { getTenantConfig } from "@/server/shared";

export const metadata = { title: "Warehouse receipt" };

const dims = (l?: number | null, w?: number | null, h?: number | null) => (l && w && h ? `${l} × ${w} × ${h}` : "—");

/** The paper the customer signs and keeps when they drop cargo off. */
export default async function ReceiptPrintPage({ params }: PageProps<"/app/warehouse/[id]/print">) {
  const auth = await requirePermission("booking.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(auth.tenantId, async (tx) => {
    const r = await tx.warehouseReceipt.findUnique({ where: { id } });
    return r ? { r, config: await getTenantConfig(tx) } : null;
  });
  if (!data) notFound();
  const { r, config } = data;
  const no = formatReceiptNo(r.receiptNo);
  const lines = receiptPackagesOf(r.packages);
  const totals = packageTotals(lines);

  return (
    <>
      <DocToolbar pdf={{ doc: "receipt", id: r.id }} backHref={`/app/warehouse/${r.id}`} backLabel={no} printLabel="Print receipt" />
      <article className={DOC_SHEET}>
        <Letterhead company={{ name: auth.tenant.name, ...config.company }} title="Warehouse receipt" number={no} sub={r.status === "VOID" ? "VOID" : undefined} />
        <div className="mt-4 grid grid-cols-2 [&>*]:-mt-px [&>*]:-ml-px">
          <Box label="Received from"><PartyBlock party={r.shipper as Party} /></Box>
          <Box label="Consignee"><PartyBlock party={(r.consignee ?? null) as Party | null} /></Box>
          <Box label="Received">{formatDateTime(r.receivedAt)}{r.receivedBy ? ` · by ${r.receivedBy}` : ""}</Box>
          <Box label="Destination">{r.destination || "—"}</Box>
          <Box label="Delivered by">{r.deliveredBy || "—"}</Box>
          <Box label="Inbound tracking no.">{r.inboundTracking || "—"}</Box>
        </div>
        <table className="mt-5 w-full border-collapse text-sm">
          <thead>
            <tr className="border-y-2 border-ink text-left text-xs uppercase tracking-wide">
              <th className="py-2 pr-2">#</th><th className="py-2 pr-2">Pieces</th><th className="py-2 pr-2">Type</th><th className="py-2 pr-2">Description</th>
              <th className="py-2 pr-2">Size (cm)</th><th className="py-2 pr-2 text-right">Weight kg</th><th className="py-2 pr-2 text-right">m³</th><th className="py-2">Marks</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => (
              <tr key={i} className="border-b border-line align-top">
                <td className="py-1.5 pr-2">{i + 1}</td><td className="py-1.5 pr-2">{l.quantity}</td><td className="py-1.5 pr-2">{l.packageType}</td><td className="py-1.5 pr-2">{l.description}</td>
                <td className="py-1.5 pr-2">{dims(l.lengthCm, l.widthCm, l.heightCm)}</td><td className="py-1.5 pr-2 text-right">{l.grossWeightKg ?? "—"}</td><td className="py-1.5 pr-2 text-right">{lineVolumeCbm(l) ? lineVolumeCbm(l).toFixed(3) : "—"}</td><td className="py-1.5">{l.marks || "—"}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-ink font-semibold"><td className="py-2 pr-2">Total</td><td className="py-2 pr-2">{totals.pieces}</td><td colSpan={3} /><td className="py-2 pr-2 text-right">{totals.grossKg || "—"}</td><td className="py-2 pr-2 text-right">{totals.cbm ? totals.cbm.toFixed(3) : "—"}</td><td /></tr>
          </tfoot>
        </table>
        {r.notes && <p className="mt-5 whitespace-pre-line text-sm"><span className="font-semibold">Notes: </span>{r.notes}</p>}
        <div className="mt-12 grid grid-cols-2 gap-10 text-sm">
          <div><div className="border-b border-ink pb-8" /><p className="mt-1 text-muted">Received for {auth.tenant.name}</p></div>
          <div><div className="border-b border-ink pb-8" /><p className="mt-1 text-muted">Delivered by (name and signature)</p></div>
        </div>
        <p className="mt-6 text-xs text-muted">Pieces, weights and sizes are as received and counted at our warehouse. Contents are as declared by the sender and have not been checked.</p>
        {config.documentTerms && <p className="mt-6 whitespace-pre-line border-t border-line pt-3 text-xs text-muted">{config.documentTerms}</p>}
      </article>
    </>
  );
}
