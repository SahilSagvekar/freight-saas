import { Plus, Send } from "lucide-react";
import Link from "next/link";
import { RatesTabs } from "@/components/app/rates-tabs";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { can, requirePermission } from "@/server/auth";
import { listRateRequests } from "@/server/rate-requests";
import { formatRateRequestNo } from "@/server/shared";

export const metadata = { title: "Rate requests" };

export default async function RateRequestsPage() {
  const auth = await requirePermission("booking.create");
  const rows = await withTenant(auth, (tx) => listRateRequests(tx));
  const manage = can(auth, "rates.manage");
  return (
    <>
      <PageHeader title="Rate requests" description="Ask several carriers for a price at once, then compare their answers side by side." actions={manage && <ButtonLink href="/app/rates/requests/new"><Plus className="size-4" aria-hidden />New rate request</ButtonLink>} />
      <RatesTabs active="/app/rates/requests" />
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={Send} title="No rate requests yet" description="When no rate fits a job, ask your carriers and agents here." />
        ) : (
          <Table>
            <thead><tr><Th>Request</Th><Th>Lane</Th><Th>Cargo</Th><Th>Answers</Th><Th>Reply by</Th><Th>Status</Th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const replied = r.recipients.filter((x) => x.status === "REPLIED").length;
                return (
                  <Tr key={r.id}>
                    <Td><Link href={`/app/rates/requests/${r.id}`} className="font-medium text-brand-700 hover:underline">{formatRateRequestNo(r.requestNo)}</Link></Td>
                    <Td>{r.origin} → {r.destination}<span className="block text-xs text-muted">{MODE_LABELS[r.mode as TransportMode]}{r.equipment ? `, ${r.equipment}` : ""}</span></Td>
                    <Td className="max-w-xs truncate">{r.cargo}</Td>
                    <Td>{replied} of {r.recipients.length}</Td>
                    <Td className="text-muted">{r.replyBy ? formatDate(r.replyBy) : "—"}</Td>
                    <Td><Badge tone={r.status === "OPEN" ? "brand" : "neutral"}>{r.status === "OPEN" ? "Open" : "Closed"}</Badge></Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
