"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { consolidateAction, type ConsolidateState } from "@/server/warehouse-actions";

/**
 * The form that the checkboxes in the receipts table belong to (they point at it with form="consolidate"). Ticking receipts
 * and pressing the button opens a new shipment carrying all of them.
 */
export function ConsolidateBar() {
  const [state, action] = useActionState<ConsolidateState, FormData>(consolidateAction, {});
  return (
    <form id="consolidate" action={action} className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted">Tick receipts, then</span>
      <Select name="mode" aria-label="Mode" className="h-9 w-32" defaultValue="OCEAN">
        <option value="OCEAN">Ocean</option>
        <option value="AIR">Air</option>
        <option value="GROUND">Road</option>
      </Select>
      <SubmitButton size="sm" pendingText="Creating…">Create shipment</SubmitButton>
      {state.error && <Alert tone="error" className="basis-full">{state.error}</Alert>}
    </form>
  );
}
