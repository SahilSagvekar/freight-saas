"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Field, Input, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { calculatorInquiryAction, type CalculatorState } from "@/server/calculator-actions";

export function LeadForm({ slug, prefill }: { slug: string; prefill: { mode: string; origin: string; destination: string; weightKg: string; estimate: string } }) {
  const [state, action] = useActionState<CalculatorState, FormData>(calculatorInquiryAction.bind(null, slug), {});
  if (state.done) return <Alert tone="success">{state.done}</Alert>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="mode" value={prefill.mode} />
      <input type="hidden" name="origin" value={prefill.origin} />
      <input type="hidden" name="destination" value={prefill.destination} />
      <input type="hidden" name="weightKg" value={prefill.weightKg} />
      <input type="hidden" name="estimate" value={prefill.estimate} />
      <div className="hidden" aria-hidden><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Your name" htmlFor="lf-n"><Input id="lf-n" name="name" required maxLength={120} /></Field>
        <Field label="Email" htmlFor="lf-e"><Input id="lf-e" name="email" type="email" required maxLength={200} /></Field>
        <Field label="Company" htmlFor="lf-c"><Input id="lf-c" name="company" maxLength={120} /></Field>
        <Field label="Phone" htmlFor="lf-p"><Input id="lf-p" name="phone" maxLength={40} /></Field>
        <Field label="What are you shipping?" htmlFor="lf-g" className="sm:col-span-2"><Input id="lf-g" name="cargo" required maxLength={500} /></Field>
        <Field label="Anything else" htmlFor="lf-m" className="sm:col-span-2"><Textarea id="lf-m" name="message" rows={2} maxLength={2000} /></Field>
      </div>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <SubmitButton pendingText="Sending…">Get my exact quote</SubmitButton>
    </form>
  );
}
