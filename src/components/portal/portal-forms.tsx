"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { MODE_LABELS, TRANSPORT_MODES } from "@/lib/domain";
import { portalBookingDetailsAction, portalBookPriceAction, portalLoginAction, portalRequestQuoteAction, portalRespondAction, portalSetPasswordAction, type PortalLoginState } from "@/server/portal-actions";

export function PortalLoginForm({ slug }: { slug: string }) {
  const [state, action] = useActionState<PortalLoginState, FormData>(portalLoginAction.bind(null, slug), {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Email" htmlFor="p-email"><Input id="p-email" name="email" type="email" autoComplete="email" defaultValue={state.email} required autoFocus /></Field>
      <Field label="Password" htmlFor="p-pw"><Input id="p-pw" name="password" type="password" autoComplete="current-password" required /></Field>
      <SubmitButton size="lg" className="w-full" pendingText="Signing in…">Sign in</SubmitButton>
      <p className="text-center text-sm text-muted">Forgot your password? Ask your contact for a new link.</p>
    </form>
  );
}

export function PortalSetPasswordForm({ slug, token }: { slug: string; token: string }) {
  const [state, action] = useActionState<PortalLoginState, FormData>(portalSetPasswordAction.bind(null, slug, token), {});
  return (
    <form action={action} className="space-y-4">
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="New password" htmlFor="sp-pw" hint="At least 10 characters."><Input id="sp-pw" name="password" type="password" autoComplete="new-password" required minLength={10} /></Field>
      <Field label="Type it again" htmlFor="sp-pw2"><Input id="sp-pw2" name="confirm" type="password" autoComplete="new-password" required /></Field>
      <SubmitButton size="lg" className="w-full" pendingText="Saving…">Save and sign in</SubmitButton>
    </form>
  );
}

export function RespondButtons({ slug, quoteId, terms }: { slug: string; quoteId: string; terms: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const go = (answer: "accept" | "decline") =>
    start(async () => {
      const f = new FormData();
      f.set("id", quoteId);
      f.set("answer", answer);
      f.set("terms", terms);
      const res = await portalRespondAction(slug, f);
      if (res.ok && res.data?.shipmentId) {
        router.push(`/portal/${slug}/shipments/${res.data.shipmentId}`);
        return;
      }
      setMsg(res.ok ? { ok: true, text: res.message ?? "Done" } : { ok: false, text: res.error });
    });
  if (msg?.ok) return <Alert tone="success">{msg.text}</Alert>;
  return (
    <div className="space-y-2">
      {msg && <Alert tone="error">{msg.text}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button size="lg" disabled={pending} onClick={() => go("accept")}>Accept this quote</Button>
        <Button size="lg" variant="ghost" disabled={pending} onClick={() => go("decline")}>Decline</Button>
      </div>
    </div>
  );
}

export type RequestPrefill = { mode?: string; origin?: string; destination?: string; cargo?: string; weightKg?: string; message?: string };

export function RequestQuoteForm({ slug, prefill = {} }: { slug: string; prefill?: RequestPrefill }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        start(async () => {
          const res = await portalRequestQuoteAction(slug, Object.fromEntries(fd.entries()));
          setMsg(res.ok ? { ok: true, text: res.message ?? "Sent" } : { ok: false, text: res.error });
          if (res.ok) form.reset();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Mode" htmlFor="rq-m"><Select id="rq-m" name="mode" defaultValue={prefill.mode ?? ""} required><option value="">Choose…</option>{TRANSPORT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
        <Field label="From" htmlFor="rq-o"><Input id="rq-o" name="origin" defaultValue={prefill.origin} required maxLength={120} /></Field>
        <Field label="To" htmlFor="rq-d"><Input id="rq-d" name="destination" defaultValue={prefill.destination} required maxLength={120} /></Field>
        <Field label="What are you shipping?" htmlFor="rq-c" className="sm:col-span-2"><Input id="rq-c" name="cargo" defaultValue={prefill.cargo} required maxLength={500} /></Field>
        <Field label="Weight (kg)" htmlFor="rq-w"><Input id="rq-w" name="weightKg" inputMode="decimal" defaultValue={prefill.weightKg} /></Field>
        <Field label="Ready on" htmlFor="rq-r"><Input id="rq-r" name="readyOn" type="date" /></Field>
        <Field label="Anything else" htmlFor="rq-msg" className="sm:col-span-2"><Textarea id="rq-msg" name="message" rows={2} defaultValue={prefill.message} maxLength={2000} /></Field>
      </div>
      {msg && <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Ask for a quote"}</Button>
    </form>
  );
}

export type PriceSearch = { mode: string; origin: string; destination: string; containers: string; weightKg: string; volumeCbm: string };

/** Under the instant prices: pick one and ask for it. The price itself is worked out again on the server. */
export function BookPriceForm({ slug, options, search }: { slug: string; options: { rateId: string; label: string }[]; search: PriceSearch }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  if (msg?.ok) return <Alert tone="success">{msg.text}</Alert>;
  return (
    <form
      className="grid gap-3 border-t border-line pt-4 sm:grid-cols-4 sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = Object.fromEntries(new FormData(e.currentTarget).entries());
        start(async () => {
          const res = await portalBookPriceAction(slug, { ...search, ...fd });
          setMsg(res.ok ? { ok: true, text: res.message ?? "Sent" } : { ok: false, text: res.error });
        });
      }}
    >
      <Field label="Book this price" htmlFor="bk-r"><Select id="bk-r" name="rateId">{options.map((o) => <option key={o.rateId} value={o.rateId}>{o.label}</option>)}</Select></Field>
      <Field label="What are you shipping?" htmlFor="bk-c" required><Input id="bk-c" name="cargo" required maxLength={500} /></Field>
      <Field label="Ready on" htmlFor="bk-d"><Input id="bk-d" name="readyOn" type="date" /></Field>
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Request booking"}</Button>
      {msg && <div className="sm:col-span-4"><Alert tone="error">{msg.text}</Alert></div>}
    </form>
  );
}

type PartyValues = { name: string; address: string; phone?: string; email?: string; taxId?: string };

export function BookingDetailsForm({ slug, shipmentId, initial }: { slug: string; shipmentId: string; initial: { shipper: PartyValues; consignee: PartyValues; goods: string; customerRef: string; readyOn: string } }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const party = (key: "shipper" | "consignee", title: string) => (
    <fieldset className="space-y-3">
      <legend className="text-sm font-semibold">{title}</legend>
      <Field label="Company or name" htmlFor={`${key}-n`} required error={errors[`${key}.name`]}><Input id={`${key}-n`} name={`${key}.name`} defaultValue={initial[key].name} maxLength={160} /></Field>
      <Field label="Address" htmlFor={`${key}-a`} required error={errors[`${key}.address`]}><Textarea id={`${key}-a`} name={`${key}.address`} rows={3} defaultValue={initial[key].address} maxLength={500} /></Field>
      <Field label="Phone" htmlFor={`${key}-p`} error={errors[`${key}.phone`]}><Input id={`${key}-p`} name={`${key}.phone`} defaultValue={initial[key].phone} maxLength={60} /></Field>
      <Field label="Email" htmlFor={`${key}-e`} error={errors[`${key}.email`]}><Input id={`${key}-e`} name={`${key}.email`} type="email" defaultValue={initial[key].email} maxLength={200} /></Field>
      <Field label="Tax or customs number" htmlFor={`${key}-t`} error={errors[`${key}.taxId`]}><Input id={`${key}-t`} name={`${key}.taxId`} defaultValue={initial[key].taxId} maxLength={60} /></Field>
    </fieldset>
  );
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const v = (k: string) => String(fd.get(k) ?? "");
        const p = (k: string) => ({ name: v(`${k}.name`), address: v(`${k}.address`), phone: v(`${k}.phone`), email: v(`${k}.email`), taxId: v(`${k}.taxId`) });
        start(async () => {
          const res = await portalBookingDetailsAction(slug, shipmentId, { shipper: p("shipper"), consignee: p("consignee"), goods: v("goods"), customerRef: v("customerRef"), readyOn: v("readyOn"), notes: v("notes") });
          setErrors(res.ok ? {} : (res.fields ?? {}));
          setMsg(res.ok ? { ok: true, text: res.message ?? "Saved" } : { ok: false, text: res.error });
          if (res.ok) router.refresh();
        });
      }}
    >
      <div className="grid gap-6 sm:grid-cols-2">{party("shipper", "Shipper")}{party("consignee", "Consignee")}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Goods" htmlFor="bd-g" required error={errors.goods} className="sm:col-span-2"><Input id="bd-g" name="goods" defaultValue={initial.goods} maxLength={500} /></Field>
        <Field label="Your reference" htmlFor="bd-r" error={errors.customerRef}><Input id="bd-r" name="customerRef" defaultValue={initial.customerRef} maxLength={80} /></Field>
        <Field label="Ready on" htmlFor="bd-d" error={errors.readyOn}><Input id="bd-d" name="readyOn" type="date" defaultValue={initial.readyOn} /></Field>
        <Field label="Anything else" htmlFor="bd-o" error={errors.notes} className="sm:col-span-2"><Textarea id="bd-o" name="notes" rows={2} maxLength={500} /></Field>
      </div>
      {msg && <Alert tone={msg.ok ? "success" : "error"}>{msg.text}</Alert>}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send booking details"}</Button>
    </form>
  );
}
