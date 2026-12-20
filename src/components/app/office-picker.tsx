import { ActionForm } from "@/components/app/action-form";
import { Select } from "@/components/ui/field";
import { moveToOfficeAction } from "@/server/office-actions";

/** Head office can move a record to an office (so that office's people see it) or back. Hidden when there are no offices. */
export function OfficePicker({ offices, kind, id, officeId }: { offices: { id: string; name: string; active: boolean }[]; kind: "quote" | "shipment" | "invoice"; id: string; officeId: string | null }) {
  const choices = offices.filter((o) => o.active || o.id === officeId);
  if (!choices.length) return null;
  return (
    <ActionForm action={moveToOfficeAction} reset={false} submitLabel="Move" className="flex items-center gap-2 [&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="id" value={id} />
      <Select name="officeId" defaultValue={officeId ?? ""} aria-label="Office" className="h-9 w-44">
        <option value="">Head office</option>
        {choices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </Select>
    </ActionForm>
  );
}
