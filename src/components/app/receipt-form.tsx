"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { PACKAGE_TYPES } from "@/lib/shipment";
import { emptyReceiptPackage, toReceiptPayload, type ReceiptForm, type ReceiptPackageForm } from "@/lib/warehouse";
import { saveReceiptAction } from "@/server/warehouse-actions";

/** Receive cargo (receiptId null) or edit a receipt that is still on hand. */
export function ReceiptFormView({ initial, receiptId }: { initial: ReceiptForm; receiptId: string | null }) {
  const router = useRouter();
  const [f, setF] = useState<ReceiptForm>(initial);
  const [nextKey, setNextKey] = useState(initial.packages.reduce((m, p) => Math.max(m, p.key), 0) + 1);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const text = (k: keyof Omit<ReceiptForm, "packages">) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setPkg = (key: number, patch: Partial<ReceiptPackageForm>) => setF((s) => ({ ...s, packages: s.packages.map((p) => (p.key === key ? { ...p, ...patch } : p)) }));
  const addPkg = () => {
    setF((s) => ({ ...s, packages: [...s.packages, emptyReceiptPackage(nextKey)] }));
    setNextKey((k) => k + 1);
  };
  const removePkg = (key: number) => setF((s) => ({ ...s, packages: s.packages.length > 1 ? s.packages.filter((p) => p.key !== key) : s.packages }));
  const pkgError = (i: number, k: string) => errors[`packages.${i}.${k}`];

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await saveReceiptAction(receiptId, toReceiptPayload(f));
      if (!res.ok) {
        setError(res.error);
        setErrors(res.fields ?? {});
        return;
      }
      setErrors({});
      router.push(`/app/warehouse/${res.data?.id ?? receiptId}`);
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card>
        <CardHeader title="1. Who it came from" description="Usually your customer. The receipt is printed in their name." />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="wr-s-name" required error={errors["shipper.name"]}><Input id="wr-s-name" value={f.shipperName} onChange={text("shipperName")} maxLength={160} /></Field>
          <Field label="Phone" htmlFor="wr-s-phone" error={errors["shipper.phone"]}><Input id="wr-s-phone" value={f.shipperPhone} onChange={text("shipperPhone")} maxLength={60} /></Field>
          <Field label="Email" htmlFor="wr-s-email" error={errors["shipper.email"]}><Input id="wr-s-email" type="email" value={f.shipperEmail} onChange={text("shipperEmail")} maxLength={200} /></Field>
          <Field label="Address" htmlFor="wr-s-addr" error={errors["shipper.address"]}><Input id="wr-s-addr" value={f.shipperAddress} onChange={text("shipperAddress")} maxLength={500} /></Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="2. Where it's going" description="Optional now. You can fill in the consignee when it ships." />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Destination" htmlFor="wr-dest" hint="City or country" error={errors.destination}><Input id="wr-dest" value={f.destination} onChange={text("destination")} maxLength={160} /></Field>
          <Field label="Consignee name" htmlFor="wr-c-name" error={errors["consignee.name"]}><Input id="wr-c-name" value={f.consigneeName} onChange={text("consigneeName")} maxLength={160} /></Field>
          <Field label="Consignee phone" htmlFor="wr-c-phone" error={errors["consignee.phone"]}><Input id="wr-c-phone" value={f.consigneePhone} onChange={text("consigneePhone")} maxLength={60} /></Field>
          <Field label="Consignee address" htmlFor="wr-c-addr" error={errors["consignee.address"]}><Input id="wr-c-addr" value={f.consigneeAddress} onChange={text("consigneeAddress")} maxLength={500} /></Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="3. What arrived" description="One line per kind of package. Weight is the total for the line, in kg; size is per piece, in cm." />
        <ul className="divide-y divide-line">
          {f.packages.map((p, i) => (
            <li key={p.key} className="space-y-3 p-5">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Line {i + 1}</p>
                <Button type="button" size="sm" variant="ghost" aria-label={`Remove line ${i + 1}`} disabled={f.packages.length === 1} onClick={() => removePkg(p.key)}><Trash2 className="size-4" /></Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Pieces" htmlFor={`wp-${p.key}-q`} required error={pkgError(i, "quantity")}><Input id={`wp-${p.key}-q`} inputMode="numeric" value={p.quantity} onChange={(e) => setPkg(p.key, { quantity: e.target.value })} /></Field>
                <Field label="Type" htmlFor={`wp-${p.key}-t`} required error={pkgError(i, "packageType")}>
                  <Select id={`wp-${p.key}-t`} value={p.packageType} onChange={(e) => setPkg(p.key, { packageType: e.target.value })}>{PACKAGE_TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
                </Field>
                <Field label="Description" htmlFor={`wp-${p.key}-d`} required className="sm:col-span-2" error={pkgError(i, "description")}><Input id={`wp-${p.key}-d`} value={p.description} onChange={(e) => setPkg(p.key, { description: e.target.value })} maxLength={300} placeholder="Household goods, food items…" /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-5">
                <Field label="Length (cm)" htmlFor={`wp-${p.key}-l`} error={pkgError(i, "lengthCm")}><Input id={`wp-${p.key}-l`} inputMode="decimal" value={p.length} onChange={(e) => setPkg(p.key, { length: e.target.value })} /></Field>
                <Field label="Width (cm)" htmlFor={`wp-${p.key}-w`} error={pkgError(i, "widthCm")}><Input id={`wp-${p.key}-w`} inputMode="decimal" value={p.width} onChange={(e) => setPkg(p.key, { width: e.target.value })} /></Field>
                <Field label="Height (cm)" htmlFor={`wp-${p.key}-h`} error={pkgError(i, "heightCm")}><Input id={`wp-${p.key}-h`} inputMode="decimal" value={p.height} onChange={(e) => setPkg(p.key, { height: e.target.value })} /></Field>
                <Field label="Weight (kg)" htmlFor={`wp-${p.key}-g`} error={pkgError(i, "grossWeightKg")}><Input id={`wp-${p.key}-g`} inputMode="decimal" value={p.weight} onChange={(e) => setPkg(p.key, { weight: e.target.value })} /></Field>
                <Field label="Marks" htmlFor={`wp-${p.key}-m`} error={pkgError(i, "marks")}><Input id={`wp-${p.key}-m`} value={p.marks} onChange={(e) => setPkg(p.key, { marks: e.target.value })} maxLength={200} /></Field>
              </div>
            </li>
          ))}
        </ul>
        <CardBody className="border-t border-line">
          <Button type="button" variant="secondary" onClick={addPkg}><Plus className="size-4" aria-hidden />Add a line</Button>
          {errors.packages && <p className="mt-2 text-sm text-danger-600">{errors.packages}</p>}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="4. Receiving details" />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Received by" htmlFor="wr-by" error={errors.receivedBy}><Input id="wr-by" value={f.receivedBy} onChange={text("receivedBy")} maxLength={120} /></Field>
          <Field label="Delivered by" htmlFor="wr-del" hint="Driver, courier or the customer" error={errors.deliveredBy}><Input id="wr-del" value={f.deliveredBy} onChange={text("deliveredBy")} maxLength={160} /></Field>
          <Field label="Inbound tracking no." htmlFor="wr-trk" error={errors.inboundTracking}><Input id="wr-trk" value={f.inboundTracking} onChange={text("inboundTracking")} maxLength={120} /></Field>
          <Field label="Warehouse location" htmlFor="wr-loc" hint="Bay, rack or bin" error={errors.location}><Input id="wr-loc" value={f.location} onChange={text("location")} maxLength={80} /></Field>
          <Field label="Notes" htmlFor="wr-notes" className="sm:col-span-2 lg:col-span-4" hint="Condition on arrival, damage, anything to remember." error={errors.notes}><Textarea id="wr-notes" rows={3} value={f.notes} onChange={text("notes")} maxLength={2000} /></Field>
        </CardBody>
      </Card>

      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex gap-3">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : receiptId ? "Save receipt" : "Receive cargo"}</Button>
      </div>
    </form>
  );
}
