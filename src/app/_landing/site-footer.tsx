import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { APP_NAME } from "@/lib/utils";
import { contactEmail, Logo, wrap } from "./ui";

/** The solid blue footer on every marketing page. Contact lives here: one email address. */
export function SiteFooter() {
  const contact = contactEmail();
  return (
    <footer className="mt-24 bg-iris-600 text-white">
      <div className={`${wrap} grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1fr]`}>
        <div>
          <Logo light />
          <p className="mt-4 max-w-xs text-sm text-iris-100">Freight forwarding software for small teams: inquiries, quotes, shipments, documents, tracking and invoices.</p>
          <p className="mt-6 font-mono text-[11px] text-iris-200">Contact</p>
          <a href={`mailto:${contact}?subject=Harborline`} className="mt-1 inline-flex items-center gap-1 text-sm text-aqua-200 hover:text-white">
            {contact}<ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </div>
        <FooterCol title="Product" links={[["Home", "/"], ["Solutions", "/solutions"], ["How it works", "/how-it-works"], ["Pricing", "/pricing"], ["Freight calculator", "/tools/freight-calculator"], ["FAQ", "/pricing#faq"]]} />
        <FooterCol title="Get started" links={[["Start free trial", "/signup"], ["Sign in", "/login"], ["Founding offer", "/pricing#plans"]]} />
        <FooterCol title="Legal" links={[["Terms", "/terms"], ["Privacy", "/privacy"]]} />
      </div>
      <div className="border-t border-white/15">
        <div className={`${wrap} flex flex-wrap items-center justify-between gap-3 py-6 font-mono text-[11px] text-iris-100`}>
          <span>Built for small freight forwarding teams</span>
          <span>© {new Date().getFullYear()} {APP_NAME}</span>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <p className="font-mono text-[11px] text-iris-200">{title}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map(([label, href]) => (
          <li key={label}>
            <Link href={href} className="hover:text-aqua-200">{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
