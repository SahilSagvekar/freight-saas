import { ArrowLeft, Pencil, Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/app/action-form";
import { PdfButton } from "@/components/app/pdf-button";
import { ReceiptStatusBadge } from "@/components/app/receipt-status";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { formatDateTime } from "@/lib/format";
import { lineVolumeCbm, type Party } from "@/lib/shipment";
import { formatReceiptNo, RECEIPT_STATUS_LABELS, receiptPackagesOf } from "@/lib/warehouse";
import { can, requirePermission } from "@/server/auth";
import { formatShipmentNo } from "@/server/shared";
import { nextReceiptStatuses, receiptTotals } from "@/server/warehouse";
import { setReceiptStatusAction, unassignReceiptAction } from "@/server/warehouse-actions";

export const metadata = { title: "Warehouse receipt" };

const ACTION_LABEL = { ON_HAND: "Back on hand", RELEASED: "Mark released", VOID: "Void", ASSIGNED: "" } as const;

export default async function ReceiptPage({ params }: PageProps<"/app/warehouse/[id]">) {
  const auth = await requirePermission("booking.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const r = await withTenant(auth.tenantId, (tx) => tx.warehouseReceipt.findUnique({ where: { id }, include: { shipment: { select: { id: true, shipmentNo: true, status: true } } } }));
  if (!r) notFound();
  const no = formatReceiptNo(r.receiptNo);
  const lines = receiptPackagesOf(r.packages);
  const t = receiptTotals(r.packages);
  const writer = can(auth, "booking.create");
  const shipper = r.shipper as Party;
  const consignee = (r.consignee ?? null) as Party | null;
  const row = (label: string, value: ReactNode) => (
    <div className="grid grid-cols-[9rem_1fr] gap-3 py-1.5 text-sm"><dt className="text-muted">{label}</dt><dd>{value || "—"}</dd></div>
  );

  return (
    <>
      <div className="mb-4"><Link href="/app/warehouse" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Warehouse</Link></div>
      <Card className="mb-6">
        <CardHeader title={`${no} · ${shipper.name ?? ""}`} description={<span className="inline-flex items-center gap-2"><ReceiptStatusBadge status={r.status} />{r.shipment && <>on <Link href={`/app/shipments/${r.shipment.id}`} className="font-medium text-brand-700 hover:underline">{formatShipmentNo(r.shipment.shipmentNo)}</Link></>}</span>} />
        <CardBody className="flex flex-wrap items-start gap-3">
          {writer && r.status === "ON_HAND" && <ButtonLink href={`/app/warehouse/${r.id}/edit`} variant="secondary"><Pencil className="size-4" aria-hidden />Edit</ButtonLink>}
          <ButtonLink href={`/app/warehouse/${r.id}/print`} variant="secondary"><Printer className="size-4" aria-hidden />Print receipt</ButtonLink>
          <PdfButton doc="receipt" id={r.id} />
          {writer && r.status === "ASSIGNED" && (
            <ActionForm action={unassignReceiptAction} reset={false} submitLabel="Take off the shipment" className="[&>button]:mt-0">
              <input type="hidden" name="id" value={r.id} />
            </ActionForm>
          )}
          {writer && nextReceiptStatuses(r.status).map((to) => (
            <ActionForm key={to} action={setReceiptStatusAction} reset={false} submitLabel={ACTION_LABEL[to] || RECEIPT_STATUS_LABELS[to]} className="[&>button]:mt-0">
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="status" value={to} />
            </ActionForm>
          ))}
        </CardBody>
        {r.status === "ON_HAND" && writer && <CardBody className="border-t border-line text-sm text-muted">To ship it, open a shipment and add it under Warehouse receipts, or tick it on the Warehouse list and press Create shipment.</CardBody>}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Details" />
          <CardBody><dl>
            {row("Received from", [shipper.name, shipper.phone, shipper.email].filter(Boolean).join(" · "))}
            {row("Address", shipper.address)}
            {row("Going to", r.destination)}
            {row("Consignee", consignee ? [consignee.name, consignee.phone].filter(Boolean).join(" · ") : null)}
            {row("Received", `${formatDateTime(r.receivedAt)}${r.receivedBy ? ` by ${r.receivedBy}` : ""}`)}
            {row("Delivered by", r.deliveredBy)}
            {row("Tracking no.", r.inboundTracking)}
            {row("Location", r.location)}
            {r.notes && row("Notes", <span className="whitespace-pre-line">{r.notes}</span>)}
          </dl></CardBody>
        </Card>
        <Card>
          <CardHeader title="Cargo" description={`${t.pieces} pieces${t.grossKg ? ` · ${t.grossKg} kg` : ""}${t.cbm ? ` · ${t.cbm} m³` : ""}`} />
          <Table>
            <thead><tr><Th>Pieces</Th><Th>Description</Th><Th>Size (cm)</Th><Th className="text-right">kg</Th><Th className="text-right">m³</Th></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <Tr key={i}>
                  <Td>{l.quantity} {l.packageType.toLowerCase()}</Td>
                  <Td>{l.description}{l.marks && <span className="block text-xs text-muted">{l.marks}</span>}</Td>
                  <Td className="text-muted">{l.lengthCm && l.widthCm && l.heightCm ? `${l.lengthCm} × ${l.widthCm} × ${l.heightCm}` : "—"}</Td>
                  <Td className="text-right">{l.grossWeightKg ?? "—"}</Td>
                  <Td className="text-right">{lineVolumeCbm(l) ? lineVolumeCbm(l).toFixed(3) : "—"}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
      </div>
    </>
  );
}
