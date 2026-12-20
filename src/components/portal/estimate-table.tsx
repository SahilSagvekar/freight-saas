import { formatDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import type { Estimate } from "@/server/pricing";

/** Sell-price estimates for customers. Never shows cost, margin or carrier. */
export function EstimateTable({ rows }: { rows: Estimate[] }) {
  if (!rows.length) return <p className="text-sm text-muted">No instant price for this route yet. Ask for a quote and we&apos;ll price it for you.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="py-2 pr-3">Option</th><th className="py-2 pr-3">Service</th><th className="py-2 pr-3">Transit</th><th className="py-2 pr-3">Price valid to</th><th className="py-2 text-right">Estimated price</th></tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line">
              <td className="py-2 pr-3">{i === 0 ? "Best price" : `Option ${i + 1}`}</td>
              <td className="py-2 pr-3">{r.equipment}</td>
              <td className="py-2 pr-3">{r.transitDays != null ? `about ${r.transitDays} days` : "—"}</td>
              <td className="py-2 pr-3">{r.validTo ? formatDate(r.validTo) : "—"}</td>
              <td className="py-2 text-right font-semibold">{formatMoney(r.sell, r.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">Estimates before tax, from current rates. Your final quote may differ with the exact cargo, dates and local charges.</p>
    </div>
  );
}
