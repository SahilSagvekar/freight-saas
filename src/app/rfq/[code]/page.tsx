import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { MODE_LABELS } from "@/lib/domain";
import { formatDate } from "@/lib/format";
import { readRfqCode } from "@/lib/rfq-code";
import { loadPublicRfq } from "@/server/rate-requests";
import { ReplyForm } from "./reply-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Rate request", robots: { index: false, follow: false } };

/** The page a carrier opens from the rate-request email. Shows the job, takes a price. No login: the signed link is the key. */
export default async function RfqPage({ params }: PageProps<"/rfq/[code]">) {
  const { code } = await params;
  const id = readRfqCode(code);
  const rfq = id ? await loadPublicRfq(id) : null;
  if (!rfq) notFound();
  const { request: r } = rfq;
  return (
    <main className="min-h-screen bg-canvas px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <header>
          <p className="text-sm text-muted">{rfq.operator} · {r.no}</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">{MODE_LABELS[r.mode]}: {r.origin} → {r.destination}</h1>
          <p className="mt-1 text-sm text-muted">For {rfq.recipient.name}{r.replyBy ? ` · please reply by ${formatDate(r.replyBy)}` : ""}</p>
        </header>
        <section className="rounded-xl border border-line bg-surface p-5 text-sm">
          <p><span className="text-muted">Cargo:</span> {r.cargo}</p>
          {r.details.map((d) => <p key={d}>{d}</p>)}
          {r.notes && <p className="mt-2 whitespace-pre-line">{r.notes}</p>}
        </section>
        <section className="rounded-xl border border-line bg-surface p-5">
          {r.status !== "OPEN" ? <Alert tone="info">This request has closed. Thank you.</Alert> : (
            <>
              {rfq.recipient.status !== "PENDING" && <Alert tone="info" className="mb-4">You already answered. Sending again replaces your earlier answer.</Alert>}
              <ReplyForm code={code} mode={r.mode} currency={rfq.recipient.replyCurrency ?? r.currency} />
            </>
          )}
        </section>
        <p className="text-center text-xs text-subtle">Sent with Harborline</p>
      </div>
    </main>
  );
}
