import { Package } from "lucide-react";
import type { ReactNode } from "react";
import { APP_NAME } from "@/lib/utils";

/** The two-panel layout shared by the sign-in and set-password pages. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_28rem]">
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-iris-600 via-iris-700 to-deep p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5 text-lg font-semibold">
          <span className="flex size-9 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25"><Package className="size-5" aria-hidden /></span>
          {APP_NAME}
        </div>
        <div className="max-w-md">
          {/* <h2 className="text-3xl font-semibold leading-tight tracking-tight">Type the job once. Every document follows.</h2> */}
          <p className="mt-4 text-brand-200">Inquiries, quotes, shipments, Bills of Lading, labels, tracking and invoices, all from one record.</p>
        </div>
        <p className="text-sm text-brand-300/70">Built for freight forwarders.</p>
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -right-40 size-[28rem] rounded-full bg-brand-400/20 blur-2xl" />
      </section>
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mb-6 mt-1 text-sm text-muted">{subtitle}</p>}
          {children}
        </div>
      </section>
    </main>
  );
}
