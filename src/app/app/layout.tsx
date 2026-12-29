import { AppNav } from "@/components/app/nav";
import { Alert } from "@/components/ui/alert";
import Link from "next/link";
import { navFor, PORTAL_LABEL, portalFor } from "@/lib/portals";
import { isInternal, requireAuth } from "@/server/auth";
import { logoutAction } from "@/server/session-actions";

export default async function AppLayout({ children }: LayoutProps<"/app">) {
  const auth = await requireAuth();
  const items = navFor(auth.permissions, auth.tenant.workspaceKind, !isInternal(auth));
  const portal = portalFor(auth.permissions);

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <AppNav
        items={items}
        tenantName={auth.tenant.name}
        userName={auth.name}
        roleName={[auth.roleName, auth.office?.name, portal ? PORTAL_LABEL[portal] : null].filter(Boolean).join(" · ")}
        logout={logoutAction}
      />
      <main className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{auth.billing.banner && (
          <Alert tone={auth.billing.banner.tone} className="mb-6 no-print">
            {auth.billing.banner.text}{" "}
            {auth.permissions.has("settings.manage") && <Link href="/app/billing" className="font-medium underline">Billing</Link>}
          </Alert>
        )}
          {children}</div>
      </main>
    </div>
  );
}
