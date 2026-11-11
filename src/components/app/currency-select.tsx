"use client";

import { Field, Select } from "@/components/ui/field";
import { CURRENCIES, currencyLabel } from "@/lib/currencies";

/** Picks the currency for one document. Keeps an unusual existing code selectable so editing never silently changes it. */
export function CurrencySelect({ value, onChange, id = "doc-currency", hint }: { value: string; onChange: (code: string) => void; id?: string; hint?: string }) {
  const options = CURRENCIES.includes(value) ? CURRENCIES : [value, ...CURRENCIES];
  return (
    <Field label="Currency" htmlFor={id} hint={hint}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((c) => <option key={c} value={c}>{currencyLabel(c)}</option>)}
      </Select>
    </Field>
  );
}
