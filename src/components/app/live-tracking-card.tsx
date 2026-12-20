import { ActionForm } from "@/components/app/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { formatDateTime } from "@/lib/format";
import { startTrackingAction, stopTrackingAction } from "@/server/tracking-actions";
import { NUMBER_TYPE_LABELS, type NumberType } from "@/server/tracking";

type Sub = { id: string; number: string; numberType: string; scac: string | null; status: string; lastStatus: string | null; lastEventAt: Date | null; error: string | null };
const TONE = { PENDING: "warn", ACTIVE: "ok", FAILED: "danger", STOPPED: "neutral" } as const;
const LABEL = { PENDING: "Starting", ACTIVE: "Live", FAILED: "Failed", STOPPED: "Stopped" } as const;

/** Live container tracking on an ocean shipment. Hidden unless the server has a tracking provider. */
export function LiveTrackingCard({ shipmentId, subs, configured, canEdit, usage, defaults }: { shipmentId: string; subs: Sub[]; configured: boolean; canEdit: boolean; usage: { used: number; limit: number }; defaults: { containerNo: string | null; masterNo: string | null } }) {
  if (!configured) return null;
  return (
    <Card>
      <CardHeader title="Live tracking" description={`Container events from the shipping line, added to the history automatically. ${usage.used} of ${usage.limit} included this month used.`} />
      {subs.length > 0 && (
        <ul className="divide-y divide-line border-b border-line">
          {subs.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
              <span><span className="font-medium">{s.number}</span> <span className="text-muted">{NUMBER_TYPE_LABELS[s.numberType as NumberType] ?? s.numberType}{s.scac ? ` · ${s.scac}` : ""}</span>
                <span className="block text-xs text-muted">{s.error ?? (s.lastStatus ? `${s.lastStatus}${s.lastEventAt ? `, ${formatDateTime(s.lastEventAt)}` : ""}` : "Waiting for the first update")}</span></span>
              <span className="flex items-center gap-2"><Badge tone={TONE[s.status as keyof typeof TONE] ?? "neutral"}>{LABEL[s.status as keyof typeof LABEL] ?? s.status}</Badge>
                {canEdit && (s.status === "ACTIVE" || s.status === "PENDING") && (
                  <ActionForm action={stopTrackingAction} reset={false} submitLabel="Stop" className="[&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs"><input type="hidden" name="id" value={s.id} /></ActionForm>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <CardBody>
          <ActionForm action={startTrackingAction} submitLabel="Track it">
            <input type="hidden" name="shipmentId" value={shipmentId} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Number type" htmlFor="lt-type"><Select id="lt-type" name="numberType" defaultValue={defaults.masterNo ? "BOL" : "CONTAINER"}><option value="BOL">{NUMBER_TYPE_LABELS.BOL}</option><option value="BOOKING">{NUMBER_TYPE_LABELS.BOOKING}</option><option value="CONTAINER">{NUMBER_TYPE_LABELS.CONTAINER}</option></Select></Field>
              <Field label="Number" htmlFor="lt-num"><Input id="lt-num" name="number" required maxLength={40} defaultValue={defaults.masterNo ?? defaults.containerNo ?? ""} /></Field>
              <Field label="Carrier SCAC" htmlFor="lt-scac" hint="Optional, e.g. MAEU. Blank: detected."><Input id="lt-scac" name="scac" maxLength={4} /></Field>
            </div>
          </ActionForm>
        </CardBody>
      )}
    </Card>
  );
}
