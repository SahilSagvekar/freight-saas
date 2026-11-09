import { adminDb } from "@/db";
import { foundingCap } from "@/lib/plans";

/** How many founding spots are left. The sign-up page shows it; the real cap is enforced under a lock in provisionTenant. */
export async function foundingSpotsLeft(): Promise<number> {
  const taken = await adminDb().tenant.count({ where: { offer: "founding" } });
  return Math.max(0, foundingCap() - taken);
}
