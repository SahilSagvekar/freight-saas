"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Fades sections in as they scroll into view. It marks <html> with `land-js` first, so elements are only hidden
 * once this script is running; without JavaScript (or with reduced motion) everything is simply shown.
 * Elements opt in with a `data-reveal` attribute and can set a stagger with the `--d` CSS variable.
 */
export function Reveal() {
  // Lives in the shared marketing layout, so it re-runs on every page change to pick up the new page's sections.
  const pathname = usePathname();
  useEffect(() => {
    const root = document.documentElement;
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-in"));
      return;
    }
    // Anything already on screen is marked visible before hiding kicks in, so nothing above the fold flickers.
    items.forEach((el) => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.9) el.classList.add("is-in");
    });
    root.classList.add("land-js");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-in");
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: "0px 0px -10% 0px", threshold: 0.12 },
    );
    items.filter((el) => !el.classList.contains("is-in")).forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      root.classList.remove("land-js");
    };
  }, [pathname]);
  return null;
}
