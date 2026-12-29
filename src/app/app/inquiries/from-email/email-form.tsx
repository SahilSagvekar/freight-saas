"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { MODE_LABELS, TRANSPORT_MODES } from "@/lib/domain";
import { MAX_EMAIL_CHARS, readIntake, type Intake } from "@/lib/email-intake";
import { createEmailInquiryAction, readEmailAction } from "@/server/email-intake-actions";

const LABELS: [keyof Intake, string, string?][] = [
  ["name", "Customer name"], ["email", "Customer email", "email"], ["company", "Company"], ["phone", "Phone"],
  ["origin", "From"], ["destination", "To"], ["equipment", "Equipment"], ["containers", "Containers"],
  ["weightKg", "Weight (kg)"], ["volumeCbm", "Volume (CBM)"], ["pallets", "Pallets"], ["readyOn", "Ready on", "date"],
];
const REQUIRED = new Set<keyof Intake>(["name", "email", "origin", "destination", "cargo"]);

export function EmailForm({ ai }: { ai: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [d, setD] = useState<Intake | null>(ai ? null : readIntake({}));
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const set = (k: keyof Intake) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setD((s) => s && { ...s, [k]: e.target.value });

  const read = () =>
    start(async () => {
      setError(null);
      setErrors({});
      const res = await readEmailAction(email);
      if (res.ok && res.data) setD(res.data);
      else {
        setError(res.ok ? "Nothing was read." : res.error);
        setD((s) => s ?? readIntake({}));
      }
    });
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      setError(null);
      const res = await createEmailInquiryAction(d, email);
      if (res.ok && res.data) return router.push(res.data.path);
      if (!res.ok) {
        setError(res.error);
        setErrors(res.fields ?? {});
      }
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Email" />
        <CardBody className="space-y-3">
          {!ai && <Alert tone="info">AI reading isn&apos;t set up on this server, so type the details in. The email is kept with the inquiry.</Alert>}
          <Textarea aria-label="Email text" rows={16} maxLength={MAX_EMAIL_CHARS} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Paste the whole email, including who it is from." />
          {ai && <Button onClick={read} disabled={pending || email.trim().length < 20}>{pending ? "Reading…" : d ? "Read again" : "Read the email"}</Button>}
          {ai && !d && error && <Alert tone="error">{error}</Alert>}
        </CardBody>
      </Card>
      {d && (
        <Card>
          <CardHeader title="Check the details" description="Empty boxes weren't in the email. Prices are worked out from these." />
          <CardBody>
            <form onSubmit={save} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Mode" htmlFor="em-mode" required error={errors.mode}><Select id="em-mode" value={d.mode} onChange={set("mode")}>{TRANSPORT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
                {LABELS.map(([k, label, type]) => (
                  <Field key={k} label={label} htmlFor={`em-${k}`} required={REQUIRED.has(k)} error={errors[k]}><Input id={`em-${k}`} type={type ?? "text"} value={d[k]} onChange={set(k)} required={REQUIRED.has(k)} /></Field>
                ))}
                <Field label="Cargo" htmlFor="em-cargo" required error={errors.cargo} className="sm:col-span-2"><Textarea id="em-cargo" rows={2} value={d.cargo} onChange={set("cargo")} maxLength={500} required /></Field>
                <Field label="Other notes" htmlFor="em-message" error={errors.message} className="sm:col-span-2"><Textarea id="em-message" rows={2} value={d.message} onChange={set("message")} maxLength={2000} /></Field>
              </div>
              {error && <Alert tone="error">{error}</Alert>}
              <Button type="submit" disabled={pending}>{pending ? "Working…" : "Save and draft a quote"}</Button>
            </form>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
