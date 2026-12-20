"use client";

import { useActionState, useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { MODE_LABELS, TRANSPORT_MODES } from "@/lib/domain";
import { portalLoginAction, portalRequestQuoteAction, portalRespondAction, portalSetPasswordAction, type PortalLoginState } from "@/server/portal-actions";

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

export function RespondButtons({ slug, quoteId }: { slug: string; quoteId: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const go = (answer: "accept" | "decline") =>
    start(async () => {
      const f = new FormData();
      f.set("id", quoteId);
      f.set("answer", answer);
      const res = await portalRespondAction(slug, f);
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
