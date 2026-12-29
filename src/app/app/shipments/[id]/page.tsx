import { ArrowLeft, Pencil } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/app/action-form";
import { ShipmentStatusBadge } from "@/components/app/shipment-status";
import { ButtonLink } from "@/components/ui/button";
import { LiveTrackingCard } from "@/components/app/live-tracking-card";
import { OfficePicker } from "@/components/app/office-picker";
import { trackingConfigured, trackingUsage } from "@/server/tracking";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { ACTIVE_SHIPMENT_STATUSES, airChargeableKg, conveyanceText, DOC_LABELS, isShipmentMode, nextShipmentStatuses, packageTotals, REFERENCE_LABELS, SHIPMENT_STATUS_LABELS, TRANSPORT_DOC_TITLE, type ShipmentMode } from "@/lib/shipment";
import { ShipmentFilesCard } from "@/components/app/shipment-files-card";
import { isInternal, requirePermission } from "@/server/auth";
import { setShipmentStatusAction } from "@/server/shipment-actions";
import { receiptTotals } from "@/server/warehouse";
import { assignReceiptsAction, unassignReceiptAction } from "@/server/warehouse-actions";
import { formatReceiptNo } from "@/lib/warehouse";
import { formatInquiryNo, formatShipmentNo } from "@/server/shared";
import { getShipment, packageLinesOf, partyOf } from "@/server/shipments";

export const metadata = { title: "Shipment" };

function Party({ title, json }: { title: string; json: unknown }) {
  const p = partyOf(json);
  return (
    <div className="text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</p>
      {p.name ? (
        <>
          <p className="mt-1 font-medium">{p.name}</p>
          <p className="whitespace-pre-line text-muted">{p.address}</p>
          <p className="text-muted">{[p.phone, p.email].filter(Boolean).join(" · ")}</p>
          {p.taxId && <p className="text-muted">Tax no. {p.taxId}</p>}
        </>
      ) : (
        <p className="mt-1 text-muted">Not set</p>
      )}
    </div>
  );
}

export default async function ShipmentPage({ params }: PageProps<"/app/shipments/[id]">) {
  const auth = await requirePermission("booking.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(auth, async (tx) => {
    const s = await getShipment(tx, id);
    if (!s) return null;
    const inquiry = s.inquiryId && isInternal(auth) ? await tx.inquiry.findUnique({ where: { id: s.inquiryId }, select: { id: true, inquiryNo: true } }) : null;
    const receipts = await tx.warehouseReceipt.findMany({ where: { shipmentId: id }, orderBy: { receiptNo: "asc" }, select: { id: true, receiptNo: true, shipper: true, packages: true } });
    const onHand = await tx.warehouseReceipt.findMany({ where: { status: "ON_HAND" }, orderBy: { receivedAt: "desc" }, take: 50, select: { id: true, receiptNo: true, shipper: true, destination: true, packages: true } });
    const tracking = await tx.trackingSubscription.findMany({ where: { shipmentId: id }, orderBy: { createdAt: "desc" } });
    const usage = trackingConfigured() && s.mode === "OCEAN" ? await trackingUsage(tx) : { used: 0, limit: 0 };
    const offices = auth.officeId ? [] : await tx.office.findMany({ select: { id: true, name: true, active: true }, orderBy: { name: "asc" } });
    const files = await tx.shipmentFile.findMany({ where: { shipmentId: id }, orderBy: { createdAt: "desc" } });
    return { files, s, inquiry, receipts, onHand, tracking, usage, offices };
  });
  if (!data) notFound();
  const { files, s, inquiry, receipts, onHand, tracking, usage, offices } = data;
  const open = (ACTIVE_SHIPMENT_STATUSES as readonly string[]).includes(s.status);
  const lines = packageLinesOf(s.packages);
  const totals = packageTotals(lines);
  const canEdit = auth.permissions.has("booking.create");
  const canMove = auth.permissions.has("manifest.update");
  const next = nextShipmentStatuses(s.status);

  const mode = isShipmentMode(s.mode) ? s.mode : "OCEAN";
  const facts: [string, string | null][] = [
    ["Mode", MODE_LABELS[s.mode as TransportMode] ?? s.mode],
    ["Route", `${s.origin} → ${s.destination}`],
    ["Customer reference", s.customerRef],
    ["Incoterm", s.incoterm],
    [{ OCEAN: "Carrier", AIR: "Airline", GROUND: "Haulier" }[mode], s.carrier],
    [DOC_LABELS[mode].conveyance, conveyanceText(mode, s.vesselOrFlight, s.voyageNo) || null],
    [REFERENCE_LABELS[mode].master ?? "Master reference", REFERENCE_LABELS[mode].master ? s.masterNo : null],
    [REFERENCE_LABELS[mode].house, s.houseNo],
    ["Container", mode === "OCEAN" ? s.containerNo : null],
    ["Seal", mode === "AIR" ? null : s.sealNo],
    ["ETD", s.etd ? formatDate(s.etd) : null],
    ["ETA", s.eta ? formatDate(s.eta) : null],
  ];

  return (
    <>
      <PageHeader
        back={<Link href="/app/shipments" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />All shipments</Link>}
        title={`${formatShipmentNo(s.shipmentNo)} · ${s.goods.slice(0, 60)}`}
        description={<span className="inline-flex flex-wrap items-center gap-2"><ShipmentStatusBadge status={s.status} />Created {formatDateTime(s.createdAt)}{inquiry && <>· from <Link className="text-brand-700 hover:underline" href={`/app/inquiries/${inquiry.id}`}>{formatInquiryNo(inquiry.inquiryNo)}</Link></>}</span>}
        actions={canEdit ? <>{!auth.officeId && <OfficePicker offices={offices} kind="shipment" id={s.id} officeId={s.officeId} />}<ButtonLink href={`/app/shipments/${s.id}/edit`} variant="secondary"><Pencil className="size-4" aria-hidden />Edit</ButtonLink></> : undefined}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <dl className="divide-y divide-line text-sm">
              {facts.filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="grid gap-1 px-5 py-2.5 sm:grid-cols-[10rem_1fr]"><dt className="text-muted">{k}</dt><dd className="break-words font-medium">{v}</dd></div>
              ))}
            </dl>
          </Card>
          <Card>
            <CardBody className="grid gap-6 sm:grid-cols-3">
              <Party title="Shipper" json={s.shipper} />
              <Party title="Consignee" json={s.consignee} />
              <Party title="Notify party" json={s.notifyParty} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Packages" description={`${totals.pieces} pieces · ${totals.grossKg} kg gross · ${totals.cbm} m³${s.mode === "AIR" ? ` · ${airChargeableKg(totals)} kg chargeable` : ""}${totals.declaredValue ? ` · ${formatMoney(totals.declaredValue, s.currency)} declared` : ""}`} />
            <ul className="divide-y divide-line text-sm">
              {lines.map((l, i) => (
                <li key={i} className="px-5 py-3">
                  <p className="font-medium">{l.quantity} × {l.packageType}: {l.description}</p>
                  <p className="text-xs text-muted">{[l.lengthCm && l.widthCm && l.heightCm ? `${l.lengthCm}×${l.widthCm}×${l.heightCm} cm` : null, l.grossWeightKg ? `${l.grossWeightKg} kg` : null, l.hsCode ? `HS ${l.hsCode}` : null, l.declaredValue ? formatMoney(l.declaredValue, s.currency) : null, l.marks].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ul>
            {totals.linesWithoutWeight > 0 && <CardBody className="border-t border-line text-xs text-muted">{totals.linesWithoutWeight} line(s) have no weight yet, so the totals are low.</CardBody>}
          </Card>
          <ShipmentFilesCard shipmentId={s.id} files={files} canEdit={canEdit} />
          {s.mode === "OCEAN" && <LiveTrackingCard shipmentId={s.id} subs={tracking} configured={trackingConfigured()} canEdit={canEdit} usage={usage} defaults={{ containerNo: s.containerNo, masterNo: s.masterNo }} />}
          {s.notes && (
            <Card><CardHeader title="Internal notes" /><CardBody className="whitespace-pre-wrap text-sm">{s.notes}</CardBody></Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Status" description={`Customers can follow progress at the tracking link on your labels.`} />
            <CardBody className="space-y-4">
              {canMove && next.length > 0 ? (
                <div className="space-y-3">
                  {next.map((to) => (
                    <ActionForm key={to} action={setShipmentStatusAction} submitLabel={`Mark ${SHIPMENT_STATUS_LABELS[to].toLowerCase()}`} className="space-y-2">
                      <input type="hidden" name="id" value={s.id} />
                      <input type="hidden" name="status" value={to} />
                      <Input name="location" aria-label="Where (optional)" placeholder="Where? (optional)" maxLength={160} />
                      <Input name="note" aria-label="Note (optional)" placeholder="Note (optional)" maxLength={500} />
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" className="size-4" />Email the customer</label>
                    </ActionForm>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">{next.length === 0 ? "No further steps." : "You can view but not change the status."}</p>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Documents" description="Each opens a print-ready page with Download PDF and Print buttons." />
            <CardBody className="flex flex-col gap-2">
              <ButtonLink href={`/app/shipments/${s.id}/bol`} variant="secondary">{TRANSPORT_DOC_TITLE[s.mode as ShipmentMode] ?? "Bill of Lading"}</ButtonLink>
              <ButtonLink href={`/app/shipments/${s.id}/packing-list`} variant="secondary">Packing list</ButtonLink>
              <ButtonLink href={`/app/shipments/${s.id}/invoice`} variant="secondary">Commercial invoice</ButtonLink>
              <ButtonLink href={`/app/shipments/${s.id}/labels`} variant="secondary">Cargo labels ({totals.pieces})</ButtonLink>
              {auth.permissions.has("payment.record") && <ButtonLink href={`/app/invoices/new?shipment=${s.id}`} variant="ghost">Create invoice for this shipment</ButtonLink>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Warehouse receipts" description={receipts.length ? "Cargo consolidated on this shipment. Its packages are on the documents." : "Consolidate cargo you've received at your warehouse."} />
            {receipts.length > 0 && (
              <ul className="divide-y divide-line border-b border-line text-sm">
                {receipts.map((r) => {
                  const t = receiptTotals(r.packages);
                  return (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                      <span><Link href={`/app/warehouse/${r.id}`} className="font-medium text-brand-700 hover:underline">{formatReceiptNo(r.receiptNo)}</Link> <span className="text-muted">· {(r.shipper as { name?: string }).name} · {t.pieces} pcs{t.grossKg ? `, ${t.grossKg} kg` : ""}</span></span>
                      {canEdit && open && (
                        <ActionForm action={unassignReceiptAction} reset={false} submitLabel="Remove" className="[&>button]:mt-0 [&>button]:h-8 [&>button]:px-3">
                          <input type="hidden" name="id" value={r.id} />
                        </ActionForm>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {canEdit && open && (
              <CardBody>
                {onHand.length === 0 ? (
                  <p className="text-sm text-muted">Nothing on hand. <Link href="/app/warehouse/new" className="font-medium text-brand-700 hover:underline">Receive cargo</Link> first.</p>
                ) : (
                  <ActionForm action={assignReceiptsAction} submitLabel="Add to this shipment">
                    <input type="hidden" name="shipmentId" value={s.id} />
                    <fieldset className="max-h-64 space-y-1 overflow-y-auto">
                      <legend className="mb-2 text-sm font-medium">On hand</legend>
                      {onHand.map((r) => {
                        const t = receiptTotals(r.packages);
                        return (
                          <label key={r.id} className="flex cursor-pointer items-start gap-2 rounded-md p-1.5 text-sm hover:bg-canvas">
                            <input type="checkbox" name="receiptId" value={r.id} className="mt-0.5 size-4 accent-brand-600" />
                            <span><span className="font-medium">{formatReceiptNo(r.receiptNo)}</span> <span className="text-muted">· {(r.shipper as { name?: string }).name}{r.destination ? ` → ${r.destination}` : ""} · {t.pieces} pcs</span></span>
                          </label>
                        );
                      })}
                    </fieldset>
                  </ActionForm>
                )}
              </CardBody>
            )}
          </Card>
          <Card>
            <CardHeader title="History" />
            <ol className="divide-y divide-line text-sm">
              {s.events.map((e) => (
                <li key={e.id} className="px-5 py-3">
                  <p className="font-medium">{SHIPMENT_STATUS_LABELS[e.status as keyof typeof SHIPMENT_STATUS_LABELS] ?? e.status}{e.location ? ` · ${e.location}` : ""}</p>
                  {e.note && <p className="text-muted">{e.note}</p>}
                  <p className="text-xs text-muted">{formatDateTime(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
