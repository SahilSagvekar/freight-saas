"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CurrencySelect } from "@/components/app/currency-select";
import { ModeChooser } from "@/components/app/mode-chooser";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { toRatePayload, type RateForm } from "@/lib/rate-form";
import { BASIS_LABELS, DEFAULT_BASIS, EQUIPMENT_SUGGESTIONS, RATE_BASES, type RateBasis } from "@/lib/rates";
import { PLACE_HINTS, isShipmentMode } from "@/lib/shipment";
import { saveRateAction } from "@/server/rate-actions";

type Carrier = { id: string; name: string };

export function RateFormView({ initial, rateId, currency: startCurrency, carriers }: { initial: RateForm; rateId: string | null; currency: string; carriers: Carrier[] }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [currency, setCurrency] = useState(startCurrency);
  const [nextKey, setNextKey] = useState(initial.charges.reduce((m, c) => Math.max(m, c.key), 0) + 1);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const text = (k: keyof RateForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setCharge = (key: number, patch: Partial<RateForm["charges"][number]>) => setF((s) => ({ ...s, charges: s.charges.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { payload, errors: local } = toRatePayload(f, currency);
    if (Object.keys(local).length) {
      setErrors(local);
      setError(Object.values(local)[0]!);
      return;
    }
    setErrors({});
    setError(null);
    start(async () => {
      const res = await saveRateAction(rateId, payload);
      if (!res.ok) {
        setError(res.error);
        setErrors(res.fields ?? {});
        return;
      }
      router.push("/app/rates");
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card>
        <CardHeader title="Lane" />
        <CardBody className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium text-ink">Mode <span className="text-danger-600" aria-hidden>*</span></p>
            <ModeChooser id="r-mode" value={f.mode} onChange={(m) => setF((s) => ({ ...s, mode: m, basis: s.basis || DEFAULT_BASIS[m] }))} error={errors.mode} />
          </div>
          {isShipmentMode(f.mode) && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From" htmlFor="r-from" required hint={PLACE_HINTS[f.mode]} error={errors.origin}><Input id="r-from" value={f.origin} onChange={text("origin")} maxLength={160} /></Field>
              <Field label="To" htmlFor="r-to" required hint={PLACE_HINTS[f.mode]} error={errors.destination}><Input id="r-to" value={f.destination} onChange={text("destination")} maxLength={160} /></Field>
              <Field label="Carrier or agent" htmlFor="r-carrier" hint="Add carriers under Rates → Carriers." error={errors.carrierId}>
                <Select id="r-carrier" value={f.carrierId} onChange={text("carrierId")}>
                  <option value="">Not specified</option>
                  {carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </Field>
              <Field label="Equipment or service" htmlFor="r-eq" required hint="For example 40HC, LCL or General cargo." error={errors.equipment}>
                <Input id="r-eq" list="r-eq-list" value={f.equipment} onChange={text("equipment")} maxLength={60} />
                <datalist id="r-eq-list">{EQUIPMENT_SUGGESTIONS[f.mode].map((e) => <option key={e} value={e} />)}</datalist>
              </Field>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Price" description={`What you pay, in ${currency}. Customers never see this.`} />
        <CardBody className="grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-1"><CurrencySelect id="r-cur" value={currency} onChange={setCurrency} /></div>
          <Field label="Charged" htmlFor="r-basis" required error={errors.basis}>
            <Select id="r-basis" value={f.basis} onChange={(e) => setF((s) => ({ ...s, basis: e.target.value as RateBasis }))}>
              <option value="">Choose…</option>
              {RATE_BASES.map((b) => <option key={b} value={b}>{BASIS_LABELS[b]}</option>)}
            </Select>
          </Field>
          <Field label="Rate" htmlFor="r-buy" required error={errors.buyAmount}><Input id="r-buy" inputMode="decimal" value={f.buyAmount} onChange={text("buyAmount")} /></Field>
          <Field label="Minimum charge" htmlFor="r-min" hint="Optional" error={errors.minAmount}><Input id="r-min" inputMode="decimal" value={f.minAmount} onChange={text("minAmount")} /></Field>
        </CardBody>
        <CardHeader title="Surcharges" description="BAF, THC, documentation fee and so on." />
        <ul className="divide-y divide-line">
          {f.charges.map((c, i) => (
            <li key={c.key} className="grid gap-3 px-5 py-3 sm:grid-cols-[1fr_9rem_11rem_auto] sm:items-start">
              <Field label="Name" htmlFor={`c-${c.key}-n`} error={errors[`charges.${i}.name`]}><Input id={`c-${c.key}-n`} value={c.name} onChange={(e) => setCharge(c.key, { name: e.target.value })} maxLength={80} /></Field>
              <Field label="Amount" htmlFor={`c-${c.key}-a`} error={errors[`charges.${i}.amount`]}><Input id={`c-${c.key}-a`} inputMode="decimal" value={c.amount} onChange={(e) => setCharge(c.key, { amount: e.target.value })} /></Field>
              <Field label="Charged" htmlFor={`c-${c.key}-p`}>
                <Select id={`c-${c.key}-p`} value={c.per} onChange={(e) => setCharge(c.key, { per: e.target.value as "UNIT" | "SHIPMENT" })}>
                  <option value="UNIT">Same as the rate</option>
                  <option value="SHIPMENT">Once per shipment</option>
                </Select>
              </Field>
              <Button type="button" size="sm" variant="ghost" className="sm:mt-6" aria-label={`Remove surcharge ${i + 1}`} onClick={() => setF((s) => ({ ...s, charges: s.charges.filter((x) => x.key !== c.key) }))}><Trash2 className="size-4" /></Button>
            </li>
          ))}
        </ul>
        <CardBody className="border-t border-line">
          <Button type="button" variant="secondary" onClick={() => { setF((s) => ({ ...s, charges: [...s.charges, { key: nextKey, name: "", amount: "", per: "UNIT" }] })); setNextKey((k) => k + 1); }}><Plus className="size-4" aria-hidden />Add a surcharge</Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Validity and transit" />
        <CardBody className="grid gap-4 sm:grid-cols-3">
          <Field label="Valid from" htmlFor="r-vf" error={errors.validFrom}><Input id="r-vf" type="date" value={f.validFrom} onChange={text("validFrom")} /></Field>
          <Field label="Valid until" htmlFor="r-vt" error={errors.validTo}><Input id="r-vt" type="date" value={f.validTo} onChange={text("validTo")} /></Field>
          <Field label="Transit time (days)" htmlFor="r-tt" error={errors.transitDays}><Input id="r-tt" inputMode="numeric" value={f.transitDays} onChange={text("transitDays")} /></Field>
          <Field label="Notes" htmlFor="r-notes" className="sm:col-span-3" hint="Free time, routing, conditions. Staff-only."><Textarea id="r-notes" rows={2} value={f.notes} onChange={text("notes")} maxLength={1000} /></Field>
        </CardBody>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : rateId ? "Save rate" : "Add rate"}</Button>
        <Button type="button" size="lg" variant="ghost" onClick={() => router.back()}>Cancel</Button>
      </div>
    </form>
  );
}
