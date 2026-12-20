import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/app/action-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatMoney } from "@/lib/money";
import { BASIS_LABELS, type RateBasis } from "@/lib/rates";
import { requirePermission } from "@/server/auth";
import { discardRateSheetAction, importRateSheetAction } from "@/server/rate-actions";
import { sheetRowsOf } from "@/server/rate-sheets";
import { listCarriers } from "@/server/rates";

export const metadata = { title: "Check rate sheet" };

export default async function RateSheetPage({ params }: PageProps<"/app/rates/sheets/[id]">) {
  const auth = await requirePermission("rates.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(auth, async (tx) => ({ sheet: await tx.rateSheet.findUnique({ where: { id } }), carriers: await listCarriers(tx, { activeOnly: true }) }));
  if (!data.sheet) notFound();
  const { sheet } = data;
  const rows = sheetRowsOf(sheet.rows);
  const good = rows.filter((r) => r.errors.length === 0).length;
  const warnings = Array.isArray(sheet.warnings) ? (sheet.warnings as string[]) : [];
  const open = sheet.status === "PARSED";

  return (
    <>
      <PageHeader back={<Link href="/app/rates/sheets" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Rate sheets</Link>} title={sheet.filename} description={`${rows.length} rows read ${sheet.method === "AI" ? "by AI" : "from the template layout"}. ${good} ready to import${rows.length - good ? `, ${rows.length - good} need fixing in the file` : ""}.`} />
      {sheet.method === "AI" && open && <Alert tone="warning" className="mb-4">AI read this sheet. Check the prices against the file before importing: it can misread a column.</Alert>}
      {warnings.length > 0 && <Alert tone="info" className="mb-4"><span className="font-medium">Notes from reading:</span> {warnings.join(" ")}</Alert>}
      {sheet.status === "IMPORTED" && <Alert tone="success" className="mb-4">{sheet.importedCount} rates imported. <Link href="/app/rates" className="font-medium underline">See rates</Link></Alert>}
      <ActionForm action={importRateSheetAction} reset={false} submitLabel={open ? "Import ticked rows" : "Already imported"} className="space-y-4">
        <input type="hidden" name="id" value={sheet.id} />
        <Card>
          <Table>
            <thead><tr><Th className="w-8" /><Th>Carrier</Th><Th>Lane</Th><Th>Equipment</Th><Th className="text-right">Rate</Th><Th>Surcharges</Th><Th>Valid</Th><Th>Problems</Th></tr></thead>
            <tbody>
              {rows.map((r, i) => {
                const ok = r.errors.length === 0;
                return (
                  <Tr key={i} className={ok ? undefined : "bg-danger-50/40"}>
                    <Td><input type="checkbox" name="row" value={i} defaultChecked={ok} disabled={!ok || !open} aria-label={`Import row ${i + 1}`} className="size-4 accent-brand-600" /></Td>
                    <Td>{r.carrierName ?? <span className="text-muted">—</span>}</Td>
                    <Td>{r.rate.origin} → {r.rate.destination}<span className="block text-xs text-muted">{MODE_LABELS[r.rate.mode as TransportMode] ?? "Unknown mode"}</span></Td>
                    <Td>{r.rate.equipment}</Td>
                    <Td className="text-right">{formatMoney(r.rate.buyAmount, r.rate.currency)}<span className="block text-xs text-muted">{BASIS_LABELS[r.rate.basis as RateBasis] ?? r.rate.basis}{r.rate.minAmount ? `, min ${formatMoney(r.rate.minAmount, r.rate.currency)}` : ""}</span></Td>
                    <Td className="text-xs">{(r.rate.charges ?? []).map((c) => `${c.name} ${formatMoney(c.amount, r.rate.currency)}${c.per === "SHIPMENT" ? "/shpt" : ""}`).join(", ") || "—"}</Td>
                    <Td className="text-xs">{r.rate.validFrom || "…"} – {r.rate.validTo || "…"}</Td>
                    <Td className="text-xs text-danger-600">{r.errors.join("; ")}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
        {open && (
          <Card>
            <CardHeader title="Import" />
            <CardBody className="grid gap-4 sm:grid-cols-2 sm:items-end">
              <Field label="Carrier for every row" htmlFor="imp-carrier" hint="Leave on 'as in the sheet' to use the names in the rows (new ones are added to Carriers).">
                <Select id="imp-carrier" name="carrierId" defaultValue={sheet.carrierId ?? ""}><option value="">As in the sheet</option>{data.carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
              </Field>
              <Checkbox name="replace" label="Archive this carrier's older rates on the same lanes" defaultChecked />
            </CardBody>
          </Card>
        )}
      </ActionForm>
      {open && (
        <div className="mt-4">
          <ActionForm action={discardRateSheetAction} reset={false} submitLabel="Discard this sheet" className="[&>button]:bg-transparent [&>button]:text-muted [&>button]:shadow-none">
            <input type="hidden" name="id" value={sheet.id} />
          </ActionForm>
        </div>
      )}
    </>
  );
}
