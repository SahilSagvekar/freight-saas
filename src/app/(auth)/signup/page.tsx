import { foundingCap } from "@/lib/plans";
import { foundingSpotsLeft } from "@/server/founding";
import { AuthShell } from "../auth-shell";
import { SignupForm } from "./signup-form";

export const metadata = { title: "Create your workspace" };
export const dynamic = "force-dynamic"; // the founding counter must be live

export default async function SignupPage() {
  const spotsLeft = await foundingSpotsLeft().catch(() => 0);
  return (
    <AuthShell title="Create your workspace" subtitle="14 days free, no card needed. Most teams are set up in an afternoon.">
      <SignupForm spotsLeft={spotsLeft} cap={foundingCap()} />
    </AuthShell>
  );
}
