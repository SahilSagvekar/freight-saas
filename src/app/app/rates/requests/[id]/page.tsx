import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/app/action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { withTenant } from "@/db";
import { MODE_LABELS, type TransportMode } from "@/lib/domain";
import { formatDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { BASIS_LABELS, chargesOf, type RateBasis } from "@/lib/rates";
import { can, requirePermission } from "@/server/auth";
import { appBaseUrl } from "@/server/base-url";
import { mailConfigured } from "@/server/mail";
import { addRecipientAction, resendRateRequestAction, saveReplyAsRateAction, setRateRequestStatusAction } from "@/server/rate-request-actions";
import { comparisonQuantity, replyTotal, replyUrl, requestDetails } from "@/server/rate-requests";
import { formatRateRequestNo } from "@/server/shared";

export const metadata = { title: "Rate request" };

const STATUS = { PENDING: { label: "Waiting", tone: "warn" }, REPLIED: { label: "Replied", tone: "ok" }, DECLINED: { label: "Declined", tone: "neutral" } } as const;

export default async function RateRequestPage({ params, searchParams }: PageProps<"/app/rates/requests/[id]"> & { searchParams: Promise<{ emailed?: string }> }) {
  const auth = await requirePermission("booking.create");
  const { id } = await params;
  const { emailed } = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const data = await withTenant(auth, async (tx) => ({
    req: await tx.rateRequest.findUnique({ where: { id }, include: { recipients: { orderBy: { createdAt: "asc" } } } }),
    carriers: await tx.carrier.findMany({ where: { active: true, email: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  }));
  if (!data.req) notFound();
  const { req } = data;
  const base = await appBaseUrl();
  const manage = can(auth, "rates.manage");
  const rows = req.recipients
    .map((r) => ({ r, total: replyTotal(req, r) }))
    .sort((a, b) => (a.r.status === "REPLIED" ? 0 : 1) - (b.r.status === "REPLIED" ? 0 : 1) || (a.total ?? Infinity) - (b.total ?? Infinity));
  const best = rows.find((x) => x.total !== null)?.r.id;
  const back = `/app/rates/requests/${req.id}`;

  return (
    <>
      <PageHeader
        back={<Link href="/app/rates/requests" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />Rate requests</Link>}
        title={`${formatRateRequestNo(req.requestNo)} · ${req.origin} → ${req.destination}`}
        description={[MODE_LABELS[req.mode as TransportMode], req.cargo, ...requestDetails(req), req.replyBy ? `Reply by ${formatDate(req.replyBy)}` : null].filter(Boolean).join(" · ")}
        actions={manage && (
          <ActionForm action={setRateRequestStatusAction} reset={false} submitLabel={req.status === "OPEN" ? "Close request" : "Reopen"} className="[&>button]:mt-0">
            <input type="hidden" name="id" value={req.id} />
            <input type="hidden" name="status" value={req.status === "OPEN" ? "CLOSED" : "OPEN"} />
          </ActionForm>
        )}
      />
      {emailed !== undefined && (mailConfigured() ? <Alert tone="success" className="mb-4">Emailed {emailed} of {req.recipients.length}. Answers show here as they come in.</Alert> : <Alert tone="warning" className="mb-4">Email isn&apos;t set up on this server, so nobody was emailed. Copy each person&apos;s link below and send it yourself.</Alert>)}
      {req.status === "CLOSED" && <Alert tone="info" className="mb-4">Closed: carriers can no longer change their prices.</Alert>}

      <Card className="mb-6">
        <CardHeader title="Answers" description="Cheapest complete answer first. Totals use the request's quantity, weight or volume." />
        <Table>
          <thead><tr><Th>From</Th><Th>Status</Th><Th className="text-right">Price</Th><Th>Surcharges</Th><Th className="text-right">Total</Th><Th>Transit</Th><Th>Valid to</Th><Th /></tr></thead>
          <tbody>
            {rows.map(({ r, total }) => {
              const s = STATUS[r.status as keyof typeof STATUS] ?? STATUS.PENDING;
              const charges = chargesOf(r.replyCharges);
              const qty = r.replyBasis ? comparisonQuantity(req, r.replyBasis as RateBasis) : null;
              return (
                <Tr key={r.id}>
                  <Td className="align-top"><span className="font-medium">{r.name}</span>{r.id === best && <Badge tone="ok" className="ml-2">Best</Badge>}<span className="block text-xs text-muted">{r.email}</span>{r.replyNotes && <span className="mt-1 block max-w-xs whitespace-pre-line text-xs">“{r.replyNotes}”</span>}</Td>
                  <Td className="align-top"><Badge tone={s.tone}>{s.label}</Badge>{r.repliedAt && <span className="block text-xs text-muted">{formatDateTime(r.repliedAt)}</span>}{!r.repliedAt && <span className="block text-xs text-muted">{r.emailedAt ? `Emailed ${formatDateTime(r.emailedAt)}` : "Not emailed"}</span>}</Td>
                  <Td className="text-right align-top">{r.replyAmount != null && r.replyCurrency ? <>{formatMoney(r.replyAmount, r.replyCurrency)}<span className="block text-xs text-muted">{BASIS_LABELS[r.replyBasis as RateBasis] ?? ""}</span></> : "—"}</Td>
                  <Td className="align-top text-xs">{charges.length ? charges.map((c) => `${c.name} ${formatMoney(c.amount, r.replyCurrency ?? "USD")}${c.per === "SHIPMENT" ? "/shpt" : ""}`).join(", ") : "—"}</Td>
                  <Td className="text-right align-top font-semibold">{total !== null && r.replyCurrency ? formatMoney(total, r.replyCurrency) : r.status === "REPLIED" ? <span className="text-xs font-normal text-muted">add quantity to compare</span> : "—"}</Td>
                  <Td className="align-top">{r.replyTransitDays != null ? `${r.replyTransitDays} d` : "—"}</Td>
                  <Td className="align-top text-sm">{r.replyValidTo ? formatDate(r.replyValidTo) : "—"}</Td>
                  <Td className="align-top">
                    <div className="flex flex-col items-start gap-2">
                      {manage && r.status === "REPLIED" && (
                        <form action={saveReplyAsRateAction} className="flex flex-wrap gap-2">
                          <input type="hidden" name="recipient" value={r.id} />
                          <input type="hidden" name="back" value={back} />
                          <input type="hidden" name="qty" value={qty ?? 1} />
                          {req.inquiryId && <input type="hidden" name="inquiry" value={req.inquiryId} />}
                          <Button type="submit" size="sm" name="quote" value="1">Quote with this</Button>
                          {!r.rateId && <Button type="submit" size="sm" variant="secondary">Save as rate</Button>}
                        </form>
                      )}
                      {r.rateId && <span className="text-xs text-muted">Saved as a rate</span>}
                      {manage && req.status === "OPEN" && (
                        <details className="text-xs">
                          <summary className="cursor-pointer text-brand-700">Their link</summary>
                          <Input readOnly value={replyUrl(base, r.id)} className="mt-1 h-8 w-64 text-xs" aria-label={`Reply link for ${r.name}`} />
                          {mailConfigured() && (
                            <ActionForm action={resendRateRequestAction} reset={false} submitLabel="Email again" className="[&>button]:mt-1 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs">
                              <input type="hidden" name="id" value={req.id} />
                              <input type="hidden" name="recipient" value={r.id} />
                            </ActionForm>
                          )}
                        </details>
                      )}
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      </Card>

      {manage && req.status === "OPEN" && (
        <Card>
          <CardHeader title="Ask someone else" />
          <CardBody>
            <ActionForm action={addRecipientAction} submitLabel="Add and email">
              <input type="hidden" name="id" value={req.id} />
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="A carrier" htmlFor="ar-c"><Select id="ar-c" name="carrierId"><option value="">— or type below —</option>{data.carriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
                <Field label="Name" htmlFor="ar-n"><Input id="ar-n" name="name" maxLength={120} /></Field>
                <Field label="Email" htmlFor="ar-e"><Input id="ar-e" name="email" type="email" maxLength={200} /></Field>
              </div>
            </ActionForm>
          </CardBody>
        </Card>
      )}
    </>
  );
}
