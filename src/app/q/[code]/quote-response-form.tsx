"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea, Checkbox } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { acceptQuoteAction, declineQuoteAction } from "@/server/quote-public-actions";

type Props = {
  code: string;
  total: string;
  currency: string;
  termsHash: string;
};

export function QuoteResponseForm({ code, total, currency, termsHash }: Props) {
  const [view, setView] = useState<"idle" | "accept" | "decline">("idle");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message?: string; error?: string } | null>(null);

  if (result?.ok) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-5 text-center">
        <p className="font-semibold text-green-800">{result.message ?? "Done"}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {view === "idle" && (
        <div className="flex gap-3">
          <Button onClick={() => setView("accept")}>Accept this quote</Button>
          <Button variant="secondary" onClick={() => setView("decline")}>Decline</Button>
        </div>
      )}

      {view === "accept" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              const res = await acceptQuoteAction({
                code,
                name: String(fd.get("name") ?? ""),
                termsHash,
              });
              if (res.ok) {
                setResult({ ok: true, message: "Thank you! Your acceptance has been recorded. We'll be in touch shortly." });
              } else {
                setResult({ ok: false, error: res.error });
              }
            });
          }}
          className="space-y-4 rounded-lg border border-line bg-surface p-5"
        >
          <h2 className="text-base font-semibold">Accept this quote</h2>
          <Field label="Your full name" htmlFor="accept-name" required>
            <Input id="accept-name" name="name" required minLength={2} maxLength={120} placeholder="Your name" />
          </Field>
          <Checkbox
            name="confirm"
            required
            label={`I confirm I accept this quote for ${total} ${currency}`}
          />
          {result && !result.ok && <Alert tone="error">{result.error}</Alert>}
          <div className="flex gap-3">
            <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Confirm acceptance"}</Button>
            <Button type="button" variant="ghost" onClick={() => { setView("idle"); setResult(null); }}>Cancel</Button>
          </div>
        </form>
      )}

      {view === "decline" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            start(async () => {
              const res = await declineQuoteAction({
                code,
                reason: String(fd.get("reason") ?? ""),
              });
              if (res.ok) {
                setResult({ ok: true, message: "Response recorded. Thank you for letting us know." });
              } else {
                setResult({ ok: false, error: res.error });
              }
            });
          }}
          className="space-y-4 rounded-lg border border-line bg-surface p-5"
        >
          <h2 className="text-base font-semibold">Decline this quote</h2>
          <Field label="Reason (optional)" htmlFor="decline-reason">
            <Textarea id="decline-reason" name="reason" maxLength={500} rows={3} placeholder="Let us know why (optional)" />
          </Field>
          {result && !result.ok && <Alert tone="error">{result.error}</Alert>}
          <div className="flex gap-3">
            <Button type="submit" variant="danger" disabled={pending}>{pending ? "Submitting…" : "Decline quote"}</Button>
            <Button type="button" variant="ghost" onClick={() => { setView("idle"); setResult(null); }}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}
