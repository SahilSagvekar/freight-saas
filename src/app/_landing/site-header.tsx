"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { btnLight, btnPrimary, Logo, wrap } from "./ui";

const NAV = [
  { href: "/solutions", label: "Solutions" },
  { href: "/how-it-works", label: "How it works" },
  { href: "/pricing", label: "Pricing" },
];

/** The marketing header: highlights the current page, and folds into a menu on phones. */
export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-white/85 backdrop-blur">
      <div className={`${wrap} flex h-16 items-center justify-between gap-6`}>
        <Logo />
        <nav className="hidden items-center gap-1 text-[14px] md:flex" aria-label="Main">
          {NAV.map((n) => {
            const active = pathname === n.href;
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-3.5 py-1.5 transition-colors motion-reduce:transition-none ${active ? "bg-iris-50 text-iris-700" : "text-[#3b4556] hover:text-iris-600"}`}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/login" className={`${btnLight} h-9 px-4 text-[13px] max-sm:hidden`}>Sign in</Link>
          <Link href="/signup" className={`${btnPrimary} h-9 px-4 text-[13px]`}>Free trial</Link>
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="flex size-9 items-center justify-center rounded-full ring-1 ring-line md:hidden"
          >
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Main" className="land-in border-t border-line bg-white md:hidden">
          <div className={`${wrap} flex flex-col py-3`}>
            {[{ href: "/", label: "Home" }, ...NAV, { href: "/login", label: "Sign in" }].map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={pathname === n.href ? "page" : undefined} className={`rounded-lg px-3 py-3 text-[15px] ${pathname === n.href ? "bg-iris-50 text-iris-700" : "text-deep"}`}>
                {n.label}
              </Link>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
