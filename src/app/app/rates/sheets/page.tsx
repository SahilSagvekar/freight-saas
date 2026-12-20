import { Download, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import { RatesTabs } from "@/components/app/rates-tabs";
import { UploadSheetForm } from "@/components/app/upload-sheet-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { formatDateTime } from "@/lib/format";
import { requirePermission } from "@/server/auth";
import { aiConfigured } from "@/server/ai";
import { listCarriers } from "@/server/rates";

export const metadata = { title: "Rate sheets" };

const TONE = { PARSED: "warn", IMPORTED: "ok", FAILED: "danger", DISCARDED: "neutral" } as const;
const LABEL = { PARSED: "To check", IMPORTED: "Imported", FAILED: "Failed", DISCARDED: "Discarded" } as const;

export default async function RateSheetsPage() {
  const auth = await requirePermission("rates.manage");
  const { sheets, carriers } = await withTenant(auth, async (tx) => ({
    sheets: await tx.rateSheet.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { carrier: { select: { name: true } } } }),
    carriers: await listCarriers(tx, { activeOnly: true }),
  }));
  const ai = aiConfigured();
  return (
    <>
      <PageHeader title="Rate sheets" description="Upload the price files carriers send you. Each one is read into rows you check before they become rates." />
      <RatesTabs active="/app/rates/sheets" />
      <Card className="mb-6">
        <CardHeader title="Upload a rate sheet" description={ai ? "Any layout works: AI reads it. Files in the template layout are read exactly, without AI." : "Use the template layout. Ask your provider to turn on AI reading to import any layout and PDFs."} />
        <CardBody className="space-y-4">
          <UploadSheetForm carriers={carriers.map((c) => ({ id: c.id, name: c.name }))} currency={auth.tenant.baseCurrency} ai={ai} />
          <p className="text-sm"><a href="/api/export/rate-template" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"><Download className="size-4" aria-hidden />Download the template (CSV)</a></p>
        </CardBody>
      </Card>
      <Card>
        {sheets.length === 0 ? (
          <EmptyState icon={FileSpreadsheet} title="No sheets yet" description="Uploaded sheets and their import results show here." />
        ) : (
          <Table>
            <thead><tr><Th>File</Th><Th>Carrier</Th><Th>Read by</Th><Th>Status</Th><Th className="text-right">Rows</Th><Th>Uploaded</Th></tr></thead>
            <tbody>
              {sheets.map((s) => (
                <Tr key={s.id}>
                  <Td>{s.status === "PARSED" || s.status === "IMPORTED" ? <Link className="font-medium text-brand-700 hover:underline" href={`/app/rates/sheets/${s.id}`}>{s.filename}</Link> : <span className="font-medium">{s.filename}</span>}{s.error && <span className="block text-xs text-danger-600">{s.error}</span>}</Td>
                  <Td>{s.carrier?.name ?? <span className="text-muted">From sheet</span>}</Td>
                  <Td>{s.method === "AI" ? "AI" : "Template"}</Td>
                  <Td><Badge tone={TONE[s.status as keyof typeof TONE] ?? "neutral"}>{LABEL[s.status as keyof typeof LABEL] ?? s.status}</Badge></Td>
                  <Td className="text-right">{s.status === "IMPORTED" ? s.importedCount : Array.isArray(s.rows) ? s.rows.length : 0}</Td>
                  <Td className="text-sm text-muted">{formatDateTime(s.createdAt)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
