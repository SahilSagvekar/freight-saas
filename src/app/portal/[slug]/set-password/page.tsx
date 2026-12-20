import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { PortalSetPasswordForm } from "@/components/portal/portal-forms";
import { PortalShell } from "@/components/portal/portal-shell";
import { describePortalSetup, loadPortalOperator } from "@/server/portal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Choose your password", robots: { index: false } };

export default async function PortalSetPasswordPage({ params, searchParams }: PageProps<"/portal/[slug]/set-password"> & { searchParams: Promise<{ token?: string }> }) {
  const { slug } = await params;
  const { token } = await searchParams;
  const op = await loadPortalOperator(slug);
  if (!op) notFound();
  const who = await describePortalSetup(token);
  return (
    <PortalShell slug={slug} operator={op.name}>
      <div className="mx-auto max-w-sm rounded-xl border border-line bg-surface p-6">
        {!who || who.tenantId !== op.id ? (
          <Alert tone="error">This link has expired or was already used. Ask {op.name} for a new one.</Alert>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Welcome, {who.name}</h1>
            <p className="mb-4 mt-1 text-sm text-muted">Choose a password for {who.email}.</p>
            <PortalSetPasswordForm slug={slug} token={token!} />
          </>
        )}
      </div>
    </PortalShell>
  );
}
