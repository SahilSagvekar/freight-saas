"use client";

import { useEffect, useState } from "react";

/** "7 of 10 founding spots left", fetched after load so the landing page itself stays static and fast. */
export function FoundingCounter({ className }: { className?: string }) {
  const [state, setState] = useState<{ left: number; cap: number } | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/founding")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { left: number | null; cap: number } | null) => {
        if (live && j && typeof j.left === "number") setState({ left: j.left, cap: j.cap });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!state) return <span className={className}>Limited founding spots</span>;
  return <span className={className}>{state.left > 0 ? `${state.left} of ${state.cap} founding spots left` : "Founding spots are full"}</span>;
}