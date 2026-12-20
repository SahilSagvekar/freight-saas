"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import type { ActionResult } from "@/server/booking-actions";

/** Like ActionForm, but shows a one-time link (or secret) the action hands back, with a copy button. */
export function LinkActionForm({ action, submitLabel, children, className, variant = "primary" }: { action: (f: FormData) => Promise<ActionResult & { link?: string }>; submitLabel: string; children?: ReactNode; className?: string; variant?: "primary" | "secondary" | "ghost" }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<(ActionResult & { link?: string }) | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        start(async () => {
          const res = await action(data);
          setState(res);
          setCopied(false);
          if (res.ok && !res.link) ref.current?.reset();
        });
      }}
    >
      {children}
      <Button type="submit" variant={variant} size="sm" disabled={pending} className="mt-3">{pending ? "Working…" : submitLabel}</Button>
      {state && !state.ok && <Alert tone="error" className="mt-3">{state.error}</Alert>}
      {state?.ok && (
        <div className="mt-3 space-y-2">
          {state.message && <Alert tone="success">{state.message}</Alert>}
          {state.link && (
            <div className="flex gap-2">
              <Input readOnly value={state.link} onFocus={(e) => e.currentTarget.select()} className="text-xs" aria-label="Link" />
              <Button type="button" size="sm" variant="secondary" onClick={() => void navigator.clipboard?.writeText(state.link!).then(() => setCopied(true))}>{copied ? "Copied" : "Copy"}</Button>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
