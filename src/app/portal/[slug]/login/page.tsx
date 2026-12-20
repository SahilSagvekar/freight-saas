import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PortalLoginForm } from "@/components/portal/portal-forms";
import { PortalShell } from "@/components/portal/portal-shell";
import { getPortalAuth, loadPortalOperator } from "@/server/portal";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function PortalLoginPage({ params }: PageProps<"/portal/[slug]/login">) {
  const { slug } = await params;
  const op = await loadPortalOperator(slug);
  if (!op) notFound();
  if (await getPortalAuth(op.id)) redirect(`/portal/${slug}`);
  return (
    <PortalShell slug={slug} operator={op.name}>
      <div className="mx-auto max-w-sm rounded-xl border border-line bg-surface p-6">
        <h1 className="mb-4 text-xl font-semibold">Sign in</h1>
        <PortalLoginForm slug={slug} />
      </div>
    </PortalShell>
  );
}
