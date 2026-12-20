"use client";

import { useRouter } from "next/navigation";
import { ActionForm } from "@/components/app/action-form";
import { Field, Input, Select } from "@/components/ui/field";
import { CURRENCIES, currencyLabel } from "@/lib/currencies";
import { MODE_LABELS } from "@/lib/domain";
import { SHIPMENT_MODES } from "@/lib/shipment";
import { uploadRateSheetAction } from "@/server/rate-actions";

export function UploadSheetForm({ carriers, currency, ai }: { carriers: { id: string; name: string }[]; currency: string; ai: boolean }) {
  const router = useRouter();
  return (
    <ActionForm action={uploadRateSheetAction} submitLabel="Read the sheet" onSuccess={(r) => r.id && router.push(`/app/rates/sheets/${r.id}`)}>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="File" htmlFor="u-file" required className="sm:col-span-2" hint={ai ? "CSV, Excel, PDF or a photo. Up to 8 MB." : "CSV or Excel in the template layout. PDFs need AI reading, which isn't set up."}>
          <Input id="u-file" name="file" type="file" required accept=".csv,.tsv,.txt,.xlsx,.xlsm,.pdf,.png,.jpg,.jpeg,.webp" className="py-1.5" />
        </Field>
        <Field label="Carrier" htmlFor="u-carrier" hint="Leave blank if the sheet names it"><Select id="u-carrier" name="carrierId"><option value="">From the sheet</option>{carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
        <Field label="Mode" htmlFor="u-mode" hint="If the sheet doesn't say"><Select id="u-mode" name="mode"><option value="">From the sheet</option>{SHIPMENT_MODES.map((m) => <option key={m} value={m}>{MODE_LABELS[m]}</option>)}</Select></Field>
        <Field label="Currency" htmlFor="u-cur" hint="If the sheet doesn't say"><Select id="u-cur" name="currency" defaultValue={currency}>{(CURRENCIES.includes(currency) ? CURRENCIES : [currency, ...CURRENCIES]).map((c) => <option key={c} value={c}>{currencyLabel(c)}</option>)}</Select></Field>
      </div>
    </ActionForm>
  );
}
