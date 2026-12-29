"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { answerQuoteLinkAction } from "@/server/quote-link-actions";

export function AnswerForm({ code, terms, total }: { code: string; terms: string; total: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"accept" | "decline">("accept");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const res = await answerQuoteLinkAction(mode === "accept" ? { accept: true, code, terms, name: String(f.get("name") ?? "") } : { accept: false, code, terms, reason: String(f.get("reason") ?? "") });
          if (res.ok) router.refresh();
          else setError(res.error);
        });
      }}
      className="space-y-4"
    >
      {mode === "accept" ? (
        <Field label="Your full name" htmlFor="qa-name" required hint={`By accepting you agree to this quote for ${total}.`}><Input id="qa-name" name="name" autoComplete="name" required minLength={2} maxLength={120} /></Field>
      ) : (
        <Field label="Why not? (optional)" htmlFor="qa-reason"><Textarea id="qa-reason" name="reason" rows={2} maxLength={500} placeholder="Price, dates, went with someone else…" /></Field>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" variant={mode === "accept" ? "primary" : "danger"} disabled={pending}>{pending ? "Sending…" : mode === "accept" ? "Accept this quote" : "Decline this quote"}</Button>
        <Button size="lg" variant="ghost" disabled={pending} onClick={() => { setMode(mode === "accept" ? "decline" : "accept"); setError(null); }}>{mode === "accept" ? "Decline" : "Back"}</Button>
      </div>
    </form>
  );
}
