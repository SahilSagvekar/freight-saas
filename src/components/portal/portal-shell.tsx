import Link from "next/link";
import type { ReactNode } from "react";
import { portalLogoutAction } from "@/server/portal-actions";

export function PortalShell({ slug, operator, who, children }: { slug: string; operator: string; who?: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href={`/portal/${slug}`} className="font-semibold text-ink">{operator}<span className="ml-2 text-sm font-normal text-muted">Customer portal</span></Link>
          {who && (
            <form action={portalLogoutAction.bind(null, slug)} className="flex items-center gap-3 text-sm">
              <span className="hidden text-muted sm:inline">{who}</span>
              <button className="rounded-lg px-2 py-1 text-muted hover:bg-canvas hover:text-ink">Sign out</button>
            </form>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
