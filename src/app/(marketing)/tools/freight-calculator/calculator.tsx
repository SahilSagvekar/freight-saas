"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { airChargeable, lclRevenueTons } from "@/lib/rates";

type Line = { key: number; qty: string; l: string; w: string; h: string; kg: string };
const CONTAINERS = [
  { name: "20' standard", cbm: 33.2, usable: 28, kg: 28_200 },
  { name: "40' standard", cbm: 67.7, usable: 58, kg: 26_700 },
  { name: "40' high cube", cbm: 76.3, usable: 68, kg: 26_500 },
];
const n = (v: string) => {
  const x = Number(v.replace(/,/g, ""));
  return Number.isFinite(x) && x > 0 ? x : 0;
};
const fmt = (x: number, d = 2) => x.toLocaleString("en", { maximumFractionDigits: d });

/** CBM, chargeable weight and container fit. Pure arithmetic in the browser: nothing is sent anywhere. */
export function FreightCalculator() {
  const [lines, setLines] = useState<Line[]>([{ key: 1, qty: "10", l: "120", w: "80", h: "100", kg: "250" }]);
  const [next, setNext] = useState(2);
  const set = (key: number, p: Partial<Line>) => setLines((s) => s.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const cbm = lines.reduce((t, x) => t + (n(x.qty) * n(x.l) * n(x.w) * n(x.h)) / 1_000_000, 0);
  const kg = lines.reduce((t, x) => t + n(x.qty) * n(x.kg), 0);
  const pieces = lines.reduce((t, x) => t + n(x.qty), 0);
  const input = "w-full rounded-lg border border-deep/15 px-3 py-2 text-sm";
  return (
    <div className="space-y-6">
      <div className="overflow-x-auto rounded-2xl border border-deep/10 bg-white p-4 shadow-sm">
        <table className="w-full min-w-[36rem] text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wide text-deep/60"><th className="pb-2">Pieces</th><th className="pb-2">Length cm</th><th className="pb-2">Width cm</th><th className="pb-2">Height cm</th><th className="pb-2">Kg each</th><th /></tr></thead>
          <tbody>
            {lines.map((x) => (
              <tr key={x.key}>
                {(["qty", "l", "w", "h", "kg"] as const).map((k) => (
                  <td key={k} className="py-1 pr-2"><input className={input} inputMode="decimal" aria-label={k} value={x[k]} onChange={(e) => set(x.key, { [k]: e.target.value })} /></td>
                ))}
                <td><button type="button" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((s) => s.filter((y) => y.key !== x.key))} className="rounded p-2 text-deep/50 hover:text-deep disabled:opacity-30"><Trash2 className="size-4" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => { setLines((s) => [...s, { key: next, qty: "1", l: "", w: "", h: "", kg: "" }]); setNext((k) => k + 1); }} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-deep hover:underline"><Plus className="size-4" />Add a line</button>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        {[["Pieces", fmt(pieces, 0)], ["Volume", `${fmt(cbm, 3)} CBM`], ["Gross weight", `${fmt(kg, 1)} kg`], ["Density", cbm ? `${fmt(kg / cbm, 0)} kg/CBM` : "—"]].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-deep/10 bg-white p-4"><p className="text-xs uppercase tracking-wide text-deep/60">{k}</p><p className="mt-1 text-xl font-semibold">{v}</p></div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-deep/10 bg-white p-5">
          <p className="font-semibold">Air freight chargeable weight</p>
          <p className="mt-1 text-3xl font-semibold">{fmt(airChargeable(kg, cbm), 1)} kg</p>
          <p className="mt-2 text-sm text-deep/70">The greater of real weight and volume weight (1 CBM = 167 kg, the IATA 6000 cm³/kg rule).</p>
        </div>
        <div className="rounded-2xl border border-deep/10 bg-white p-5">
          <p className="font-semibold">Ocean LCL billable</p>
          <p className="mt-1 text-3xl font-semibold">{fmt(kg || cbm ? lclRevenueTons(kg, cbm) : 0)} W/M</p>
          <p className="mt-2 text-sm text-deep/70">Weight or measure: the greater of tonnes and CBM, usually with a 1 W/M minimum.</p>
        </div>
      </div>
      <div className="rounded-2xl border border-deep/10 bg-white p-5">
        <p className="font-semibold">Will it fit in a container?</p>
        <ul className="mt-3 space-y-2 text-sm">
          {CONTAINERS.map((c) => {
            const fill = cbm / c.usable;
            const over = fill > 1 || kg > c.kg;
            return (
              <li key={c.name} className="flex items-center gap-3">
                <span className="w-32 shrink-0">{c.name}</span>
                <span className="h-3 flex-1 overflow-hidden rounded-full bg-deep/10"><span className={`block h-full ${over ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${Math.min(100, fill * 100)}%` }} /></span>
                <span className="w-44 shrink-0 text-right">{over ? (kg > c.kg ? "Too heavy" : `Needs ${Math.ceil(fill)} containers`) : `${fmt(fill * 100, 0)}% of usable space`}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-deep/60">Usable space assumes typical loading losses (about 85–90% of the internal volume). Weights are typical maximum payloads; road limits in your country may be lower.</p>
      </div>
    </div>
  );
}
