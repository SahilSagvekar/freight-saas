import Link from "next/link";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/app/rates", label: "Rates" },
  { href: "/app/quotes/instant", label: "Instant quote" },
  { href: "/app/rates/requests", label: "Rate requests" },
  { href: "/app/rates/sheets", label: "Rate sheets" },
  { href: "/app/rates/carriers", label: "Carriers" },
  { href: "/app/rates/margins", label: "Margin rules" },
] as const;

/** Sub-navigation shared by the pricing screens. */
export function RatesTabs({ active }: { active: (typeof TABS)[number]["href"] }) {
  return (
    <nav className="mb-5 flex flex-wrap gap-1 border-b border-line" aria-label="Pricing">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-medium", active === t.href ? "border-brand-600 text-brand-700" : "border-transparent text-muted hover:text-ink")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
