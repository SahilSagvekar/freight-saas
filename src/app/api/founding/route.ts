import { NextResponse } from "next/server";
import { foundingCap } from "@/lib/plans";
import { foundingSpotsLeft } from "@/server/founding";

/** Public and tiny: lets the (statically built) landing page show how many founding spots are left. */
export async function GET() {
  const left = await foundingSpotsLeft().catch(() => null);
  return NextResponse.json({ left, cap: foundingCap() }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}