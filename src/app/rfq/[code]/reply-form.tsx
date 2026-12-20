"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { CURRENCIES, currencyLabel } from "@/lib/currencies";
import { toMinor } from "@/lib/money";
import { BASIS_LABELS, DEFAULT_BASIS, RATE_BASES, type RateBasis } from "@/lib/rates";
import type { ShipmentMode } from "@/lib/shipment";
import { submitRateReplyAction } from "@/server/rate-request-actions";

export function ReplyForm({ code, mode, currency: startCurrency }: { code: string; mode: ShipmentMode; currency: string }) {
  const [currency, setCurrency] = useState(startCurrency);
  const [basis, setBasis] = useState<RateBasis>(DEFAULT_BASIS[mode]);
  const [amount, setAmount] = useState("");
  const [charges, setCharges] = useState<{ key: number; name: string; amount: string; per: "UNIT" | "SHIPMENT" }[]>([]);
  const [key, setKey] = useState(1);
  const [transit, setTransit] = useState("");
  const [validTo, setValidTo] = useState("");
  const [notes, setNotes] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = (decline: boolean) => {
    setError(null);
    let payload: unknown;
    if (decline) payload = { decline: true, notes };
    else {
      const price = toMinor(amount, currency);
      if (price === null) return setError("Enter your price as a number, like 1250 or 1250.50");
      const cs = charges.filter((c) => c.name.trim() || c.amount.trim()).map((c) => ({ name: c.name, amount: toMinor(c.amount, currency), per: c.per }));
      if (cs.some((c) => c.amount === null || !c.name.trim())) return setError("Give each surcharge a name and an amount");
      const t = transit.trim() === "" ? null : Number(transit);
      if (t !== null && (!Number.isInteger(t) || t < 0)) return setError("Transit time is whole days");
      payload = { decline: false, currency, basis, amount: price, charges: cs, transitDays: t, validTo, notes };
    }
    start(async () => {
      const res = await submitRateReplyAction(code, payload);
      if (!res.ok) setError(res.error);
      else setDone(res.message ?? "Sent");
    });
  };

  if (done) return <Alert tone="success">{done} You can open this link again to change your answer while the request is open.</Alert>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); send(false); }} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Currency" htmlFor="rp-cur"><Select id="rp-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>{(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((c) => <option key={c} value={c}>{currencyLabel(c)}</option>)}</Select></Field>
        <Field label="Your price" htmlFor="rp-amt" required><Input id="rp-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Charged" htmlFor="rp-basis"><Select id="rp-basis" value={basis} onChange={(e) => setBasis(e.target.value as RateBasis)}>{RATE_BASES.map((b) => <option key={b} value={b}>{BASIS_LABELS[b]}</option>)}</Select></Field>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Surcharges <span className="font-normal text-muted">(optional)</span></p>
        {charges.map((c) => (
          <div key={c.key} className="grid gap-2 sm:grid-cols-[1fr_8rem_10rem_auto]">
            <Input aria-label="Surcharge name" placeholder="BAF, THC, docs…" value={c.name} onChange={(e) => setCharges((s) => s.map((x) => (x.key === c.key ? { ...x, name: e.target.value } : x)))} />
            <Input aria-label="Amount" inputMode="decimal" value={c.amount} onChange={(e) => setCharges((s) => s.map((x) => (x.key === c.key ? { ...x, amount: e.target.value } : x)))} />
            <Select aria-label="Charged" value={c.per} onChange={(e) => setCharges((s) => s.map((x) => (x.key === c.key ? { ...x, per: e.target.value as "UNIT" | "SHIPMENT" } : x)))}><option value="UNIT">Same as price</option><option value="SHIPMENT">Per shipment</option></Select>
            <Button type="button" variant="ghost" size="sm" aria-label="Remove" onClick={() => setCharges((s) => s.filter((x) => x.key !== c.key))}><Trash2 className="size-4" /></Button>
          </div>
        ))}
        <Button type="button" variant="secondary" size="sm" onClick={() => { setCharges((s) => [...s, { key, name: "", amount: "", per: "UNIT" }]); setKey((k) => k + 1); }}><Plus className="size-4" aria-hidden />Add a surcharge</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Transit time (days)" htmlFor="rp-tt"><Input id="rp-tt" inputMode="numeric" value={transit} onChange={(e) => setTransit(e.target.value)} /></Field>
        <Field label="Price valid until" htmlFor="rp-vt"><Input id="rp-vt" type="date" value={validTo} onChange={(e) => setValidTo(e.target.value)} /></Field>
      </div>
      <Field label="Notes" htmlFor="rp-notes"><Textarea id="rp-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Routing, free time, conditions" /></Field>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Sending…" : "Send my price"}</Button>
        <Button type="button" size="lg" variant="ghost" disabled={pending} onClick={() => send(true)}>Can&apos;t quote this one</Button>
      </div>
    </form>
  );
}
