import { Paperclip } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ShipmentStatusBadge } from "@/components/app/shipment-status";
import { BookingDetailsForm } from "@/components/portal/portal-forms";
import { PortalShell } from "@/components/portal/portal-shell";
import { PortalUploadForm } from "@/components/portal/upload-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate, formatDateTime } from "@/lib/format";
import { dayString, SHIPMENT_STATUS_LABELS, type ShipmentStatus } from "@/lib/shipment";
import { fileSize } from "@/lib/shipment-files";
import { getPortalAuth, loadPortalOperator, portalShipment } from "@/server/portal";
import { formatShipmentNo } from "@/server/shared";
import { partyOf } from "@/server/shipments";
import { storageConfigured } from "@/server/storage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shipment", robots: { index: false } };

export default async function PortalShipmentPage({ params }: PageProps<"/portal/[slug]/shipments/[id]">) {
  const { slug, id } = await params;
  const op = await loadPortalOperator(slug);
  if (!op) notFound();
  const me = await getPortalAuth(op.id);
  if (!me) redirect(`/portal/${slug}/login`);
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) notFound();
  const s = await withTenant(op.id, (tx) => portalShipment(tx, me.email, id));
  if (!s) notFound();
  return (
    <PortalShell slug={slug} operator={op.name} who={me.name}>
      <Link href={`/portal/${slug}`} className="text-sm text-muted hover:text-ink">← Your account</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{formatShipmentNo(s.shipmentNo)} · {s.origin} → {s.destination}</h1>
          <p className="mt-1 text-sm text-muted">{[MODE_LABELS[s.mode as TransportMode], s.etd && `leaves ${formatDate(s.etd)}`, s.eta && `arrives ${formatDate(s.eta)}`].filter(Boolean).join(" · ")}</p>
        </div>
        <ShipmentStatusBadge status={s.status} />
      </div>
      <div className="space-y-6">
        {s.canBook && (
          <Card>
            <CardHeader title="Booking details" description="Used on the transport documents, so please write names and addresses in full. You can change them until the cargo moves." />
            <CardBody><BookingDetailsForm slug={slug} shipmentId={s.id} initial={{ shipper: partyOf(s.shipper), consignee: partyOf(s.consignee), goods: s.goods === "To be confirmed" ? "" : s.goods, customerRef: s.customerRef ?? "", readyOn: dayString(s.etd) }} /></CardBody>
          </Card>
        )}
        <Card>
          <CardHeader title="Documents" />
          {s.files.length > 0 && (
            <ul className="divide-y divide-line border-b border-line text-sm">
              {s.files.map((f) => (
                <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <a href={`/portal/${slug}/files/${f.id}`} className="inline-flex items-center gap-1.5 break-all font-medium text-brand-700 hover:underline"><Paperclip className="size-4 shrink-0" aria-hidden />{f.name}</a>
                  <span className="text-xs text-muted">{fileSize(f.size)} · {f.uploadedByEmail === me.email ? "sent by you" : `from ${op.name}`} · {formatDate(f.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
          <CardBody>{storageConfigured() ? <PortalUploadForm slug={slug} shipmentId={s.id} /> : <p className="text-sm text-muted">Please email documents to us.</p>}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Progress" />
          <ol className="divide-y divide-line text-sm">
            {/* Staff notes stay private: only the step, the place and the time. */}
            {s.events.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 px-5 py-3"><span className="font-medium">{SHIPMENT_STATUS_LABELS[e.status as ShipmentStatus] ?? e.status}{e.location ? ` · ${e.location}` : ""}</span><span className="text-muted">{formatDateTime(e.createdAt)}</span></li>
            ))}
          </ol>
        </Card>
      </div>
    </PortalShell>
  );
}
