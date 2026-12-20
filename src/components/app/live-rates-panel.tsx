import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import { billableQuantity, isRateBasis, quoteLinesFromRate, rateCost, sellTotal, BASIS_UNIT } from "@/lib/rates";
import type { ShipmentMode } from "@/lib/shipment";
import { fetchLiveRates, liveRatesConfigured, liveRatesName } from "@/server/live-rates";
import type { Cargo } from "@/server/pricing";
import { useLiveRateAction } from "@/server/rate-actions";

/** Spot rates from the outside provider, priced like your own. Renders nothing when no provider is set up. */
export async function LiveRatesPanel({ mode, origin, destination, equipment, cargo, markupBp, canSave, currency = "USD", inquiry }: { mode: ShipmentMode; origin: string; destination: string; equipment?: string; cargo: Cargo; markupBp: number; canSave: boolean; back?: string; currency?: string; inquiry?: string }) {
  if (!liveRatesConfigured()) return null;
  const res = await fetchLiveRates({ mode, origin, destination, equipment, containers: cargo.containers, weightKg: cargo.kg, volumeCbm: cargo.cbm }, currency);
  const priced = res.rows.flatMap((r) => {
    if (!isRateBasis(r.rate.basis)) return [];
    const qty = billableQuantity(r.rate.basis, cargo, mode);
    if (!qty) return [];
    try {
      const rate = { ...r.rate, carrierName: r.carrierName };
      const cost = rateCost(rate, qty).total;
      return [{ r, qty, cost, sell: sellTotal(quoteLinesFromRate(rate, qty, markupBp)) }];
    } catch {
      return [];
    }
  }).sort((a, b) => a.cost - b.cost);
  return (
    <Card>
      <CardHeader title={liveRatesName()} description={res.error ?? `${priced.length} spot rate${priced.length === 1 ? "" : "s"}${res.cached ? " (from the last 10 minutes)" : ""}. Choosing one saves it to your rates.`} />
      {priced.length > 0 ? (
        <Table>
          <thead><tr><Th>Carrier</Th><Th>Equipment</Th><Th>Charged on</Th><Th>Transit</Th><Th className="text-right">Cost</Th><Th className="text-right">Sell</Th><Th /></tr></thead>
          <tbody>
            {priced.map(({ r, qty, cost, sell }, i) => (
              <Tr key={i}>
                <Td className="font-medium">{r.carrierName ?? "—"}</Td>
                <Td>{r.rate.equipment}</Td>
                <Td>{qty} {BASIS_UNIT[r.rate.basis as keyof typeof BASIS_UNIT]}</Td>
                <Td>{r.rate.transitDays != null ? `${r.rate.transitDays} d` : "—"}</Td>
                <Td className="text-right">{formatMoney(cost, r.rate.currency)}</Td>
                <Td className="text-right font-semibold">{formatMoney(sell, r.rate.currency)}</Td>
                <Td>
                  {canSave && (
                    <form action={useLiveRateAction}>
                      <input type="hidden" name="rate" value={JSON.stringify(r.rate)} />
                      <input type="hidden" name="carrier" value={r.carrierName ?? ""} />
                      <input type="hidden" name="qty" value={qty} />
                      <input type="hidden" name="markup" value={markupBp} />
                      {inquiry && <input type="hidden" name="inquiry" value={inquiry} />}
                      <Button type="submit" size="sm">Quote this</Button>
                    </form>
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      ) : !res.error ? <CardBody className="text-sm text-muted">No live rates for this lane right now.</CardBody> : null}
    </Card>
  );
}
