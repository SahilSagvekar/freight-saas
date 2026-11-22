import type { ReactNode } from "react";
import { body } from "@/app/_landing/fonts";
import { Reveal } from "@/app/_landing/reveal";
import { SiteFooter } from "@/app/_landing/site-footer";
import { SiteHeader } from "@/app/_landing/site-header";

/** Shared frame for the public marketing pages: header, footer, and the scroll-in animations. */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`${body.className} flex min-h-screen flex-col overflow-x-clip bg-white text-deep`}>
      <Reveal />
      <SiteHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
