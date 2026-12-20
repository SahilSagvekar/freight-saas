"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ModeChooser } from "@/components/app/mode-chooser";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { EQUIPMENT_SUGGESTIONS } from "@/lib/rates";
import { isShipmentMode, PLACE_HINTS } from "@/lib/shipment";
import { parseNumber } from "@/lib/shipment-form";
import { createRateRequestAction } from "@/server/rate-request-actions";

type Carrier = { id: string; name: string; email: string; mode: string | null };
export type RequestPrefill = { mode: string; origin: string; destination: string; cargo: string; equipment: string; quantity: string; weightKg: string; volumeCbm: string; readyOn: string; replyBy: string; notes: string; inquiryId: string | null };

export function RateRequestForm({ initial, carriers }: { initial: RequestPrefill; carriers: Carrier[] }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [extra, setExtra] = useState<{ key: number; name: string; email: string }[]>([]);
  const [nextKey, setNextKey] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const text = (k: keyof RequestPrefill) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const fitting = carriers.filter((c) => !c.mode || !f.mode || c.mode === f.mode);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const num = (v: string, key: string) => {
      const n = parseNumber(v);
      if (Number.isNaN(n)) local[key] = "Enter a number";
      return n === null || Number.isNaN(n) ? null : n;
    };
    const local: Record<string, string> = {};
    const payload = {
      mode: f.mode, origin: f.origin, destination: f.destination, cargo: f.cargo, equipment: f.equipment,
      quantity: num(f.quantity, "quantity"), weightKg: num(f.weightKg, "weightKg"), volumeCbm: num(f.volumeCbm, "volumeCbm"),
      readyOn: f.readyOn, replyBy: f.replyBy, notes: f.notes, inquiryId: f.inquiryId,
      recipients: [...carriers.filter((c) => picked.has(c.id)).map((c) => ({ carrierId: c.id, name: c.name, email: c.email })), ...extra.filter((x) => x.name.trim() || x.email.trim()).map((x) => ({ carrierId: null, name: x.name, email: x.email }))],
    };
    if (Object.keys(local).length) {
      setErrors(local);
      setError(Object.values(local)[0]!);
      return;
    }
    setError(null);
    start(async () => {
      const res = await createRateRequestAction(payload);
      if (!res.ok) {
        setError(res.error);
        setErrors(res.fields ?? {});
        return;
      }
      router.push(`/app/rates/requests/${res.data!.id}?emailed=${res.data!.emailed}`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card>
        <CardHeader title="The job" description="This is what carriers see on their reply page." />
        <CardBody className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium text-ink">Mode <span className="text-danger-600" aria-hidden>*</span></p>
            <ModeChooser id="rq-mode" value={f.mode} onChange={(m) => setF((s) => ({ ...s, mode: m }))} error={errors.mode} />
          </div>
          {isShipmentMode(f.mode) && (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="From" htmlFor="rq-from" required hint={PLACE_HINTS[f.mode]} error={errors.origin}><Input id="rq-from" value={f.origin} onChange={text("origin")} maxLength={160} /></Field>
              <Field label="To" htmlFor="rq-to" required hint={PLACE_HINTS[f.mode]} error={errors.destination}><Input id="rq-to" value={f.destination} onChange={text("destination")} maxLength={160} /></Field>
              <Field label="Equipment" htmlFor="rq-eq" error={errors.equipment}><Input id="rq-eq" list="rq-eq-list" value={f.equipment} onChange={text("equipment")} maxLength={60} /><datalist id="rq-eq-list">{EQUIPMENT_SUGGESTIONS[f.mode].map((x) => <option key={x} value={x} />)}</datalist></Field>
              <Field label="Cargo" htmlFor="rq-cargo" required className="sm:col-span-3" error={errors.cargo}><Textarea id="rq-cargo" rows={2} value={f.cargo} onChange={text("cargo")} maxLength={1000} placeholder="Ceramic tiles on pallets, not hazardous" /></Field>
              <Field label="Quantity" htmlFor="rq-qty" hint="Containers, pallets or trucks" error={errors.quantity}><Input id="rq-qty" inputMode="decimal" value={f.quantity} onChange={text("quantity")} /></Field>
              <Field label="Weight (kg)" htmlFor="rq-kg" error={errors.weightKg}><Input id="rq-kg" inputMode="decimal" value={f.weightKg} onChange={text("weightKg")} /></Field>
              <Field label="Volume (CBM)" htmlFor="rq-cbm" error={errors.volumeCbm}><Input id="rq-cbm" inputMode="decimal" value={f.volumeCbm} onChange={text("volumeCbm")} /></Field>
              <Field label="Cargo ready" htmlFor="rq-ready" error={errors.readyOn}><Input id="rq-ready" type="date" value={f.readyOn} onChange={text("readyOn")} /></Field>
              <Field label="Reply by" htmlFor="rq-by" error={errors.replyBy}><Input id="rq-by" type="date" value={f.replyBy} onChange={text("replyBy")} /></Field>
              <Field label="Notes for carriers" htmlFor="rq-notes" className="sm:col-span-3" error={errors.notes}><Textarea id="rq-notes" rows={2} value={f.notes} onChange={text("notes")} maxLength={2000} placeholder="Incoterm, free time needed, special handling…" /></Field>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Who to ask" description="Each gets a private link to send their price. No login needed." />
        <CardBody className="space-y-3">
          {fitting.length === 0 ? <p className="text-sm text-muted">No carriers with a pricing email{f.mode ? " for this mode" : ""} yet. Add them under Rates → Carriers, or type them below.</p> : (
            <div className="grid gap-2 sm:grid-cols-2">
              {fitting.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
                  <input type="checkbox" className="size-4 accent-brand-600" checked={picked.has(c.id)} onChange={(e) => setPicked((s) => { const n = new Set(s); if (e.target.checked) n.add(c.id); else n.delete(c.id); return n; })} />
                  <span className="font-medium">{c.name}</span><span className="truncate text-muted">{c.email}</span>
                </label>
              ))}
            </div>
          )}
          {extra.map((x) => (
            <div key={x.key} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <Field label="Name" htmlFor={`x-${x.key}-n`}><Input id={`x-${x.key}-n`} value={x.name} onChange={(e) => setExtra((s) => s.map((y) => (y.key === x.key ? { ...y, name: e.target.value } : y)))} /></Field>
              <Field label="Email" htmlFor={`x-${x.key}-e`}><Input id={`x-${x.key}-e`} type="email" value={x.email} onChange={(e) => setExtra((s) => s.map((y) => (y.key === x.key ? { ...y, email: e.target.value } : y)))} /></Field>
              <Button type="button" variant="ghost" size="sm" aria-label="Remove" onClick={() => setExtra((s) => s.filter((y) => y.key !== x.key))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <Button type="button" variant="secondary" onClick={() => { setExtra((s) => [...s, { key: nextKey, name: "", email: "" }]); setNextKey((k) => k + 1); }}><Plus className="size-4" aria-hidden />Someone else</Button>
          {errors.recipients && <p className="text-sm text-danger-600">{errors.recipients}</p>}
        </CardBody>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex gap-3">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Sending…" : "Send rate request"}</Button>
        <Button type="button" size="lg" variant="ghost" onClick={() => router.back()}>Cancel</Button>
      </div>
    </form>
  );
}
