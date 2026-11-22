import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { APP_NAME } from "@/lib/utils";

/*
 * Building blocks shared by every marketing page (home, solutions, how it works, pricing), so the pages stay
 * consistent and each one only describes its own content.
 */

export const wrap = "mx-auto max-w-6xl px-6";
const pill = "inline-flex h-10 whitespace-nowrap items-center justify-center gap-2 rounded-full px-5 text-[14px] font-medium transition-colors motion-reduce:transition-none";
export const btnPrimary = `${pill} land-shine bg-iris-600 text-white hover:bg-iris-700`;
export const btnLight = `${pill} bg-white text-deep ring-1 ring-line hover:ring-iris-300`;
export const btnAqua = `${pill} land-shine bg-aqua-300 text-deep hover:bg-aqua-200`;
export const btnGhostDark = `${pill} bg-white/15 text-white hover:bg-white/25`;
export const heading = "text-[clamp(2rem,4.2vw,3.25rem)] font-normal leading-[1.12] tracking-[-0.02em] text-deep text-balance";
export const lift = "transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-pop motion-reduce:transition-none";
export const softCard = "rounded-2xl bg-gradient-to-br from-white to-iris-50/70 ring-1 ring-iris-100/70";

/** Stagger delay for an animated element, read by the --d CSS variable in globals.css. */
export const d = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

export const contactEmail = () => process.env.CONTACT_EMAIL ?? "support@example.com";
export const mailto = () => `mailto:${contactEmail()}?subject=Harborline`;

/** The small label that sits above each section title. */
export function Chip({ children, tone = "light" }: { children: ReactNode; tone?: "light" | "dark" }) {
  return (
    <span className={`inline-block w-fit rounded-full px-3 py-1 text-[12px] font-medium leading-none ${tone === "dark" ? "bg-white/10 text-aqua-200" : "bg-iris-50 text-iris-700 ring-1 ring-iris-100"}`}>
      {children}
    </span>
  );
}

/** Headline with its second line in the brand blue. */
export function Title({ first, accent, as: Tag = "h2", className = "" }: { first: ReactNode; accent: ReactNode; as?: "h1" | "h2"; className?: string }) {
  return (
    <Tag className={`${heading} ${className}`}>
      {first} <span className="block text-iris-600">{accent}</span>
    </Tag>
  );
}

/** A soft blue or mint glow behind a block. Purely decorative; drifts slowly. */
export function Glow({ className, slow = false }: { className: string; slow?: boolean }) {
  return <div aria-hidden className={`pointer-events-none absolute rounded-full blur-3xl ${slow ? "land-drift-slow" : "land-drift"} ${className}`} />;
}

/** A content block that fades up as it scrolls into view. */
export function Section({ id, children, className = "", glow }: { id?: string; children: ReactNode; className?: string; glow?: ReactNode }) {
  return (
    <section id={id} className={`${wrap} relative mt-24 scroll-mt-24 ${className}`}>
      {glow}
      <div data-reveal className="relative">{children}</div>
    </section>
  );
}

/** Centered section heading: chip, two-line title, optional intro. */
export function SectionHead({ chip, first, accent, intro, center = true }: { chip: string; first: ReactNode; accent: ReactNode; intro?: ReactNode; center?: boolean }) {
  return (
    <div className={center ? "text-center" : ""}>
      <Chip>{chip}</Chip>
      <Title first={first} accent={accent} className={`mt-4 ${center ? "mx-auto max-w-3xl" : "max-w-3xl"}`} />
      {intro && <p className={`mt-4 text-muted ${center ? "mx-auto max-w-xl" : "max-w-xl"}`}>{intro}</p>}
    </div>
  );
}

/** The top of an inner page: chip, big two-line title, intro, optional buttons. Plays on load. */
export function PageHero({ chip, first, accent, intro, children }: { chip: string; first: ReactNode; accent: ReactNode; intro: ReactNode; children?: ReactNode }) {
  return (
    <section className="relative">
      <Glow className="left-1/2 top-6 h-72 w-[40rem] -translate-x-1/2 bg-iris-100/70" />
      <Glow slow className="left-[62%] top-32 h-52 w-72 bg-mint-100/80" />
      <div className={`${wrap} relative pt-16 text-center lg:pt-20`}>
        <div className="land-in flex justify-center" style={d(0)}><Chip>{chip}</Chip></div>
        <div className="land-in" style={d(100)}>
          <Title as="h1" first={first} accent={accent} className="mx-auto mt-5 max-w-4xl text-[clamp(2.4rem,5vw,3.9rem)]" />
        </div>
        <p className="land-in mx-auto mt-6 max-w-2xl text-[17px] leading-relaxed text-muted" style={d(220)}>{intro}</p>
        {children && <div className="land-in mt-8 flex flex-wrap justify-center gap-3" style={d(340)}>{children}</div>}
      </div>
    </section>
  );
}

/** Our own banner graphic: a stack of shipping containers drawn as blocks that bob gently. */
export function ContainerStack({ className = "" }: { className?: string }) {
  const rows = [
    [0, 1, 1, 0],
    [1, 1, 1, 1],
    [1, 0, 1, 1],
    [1, 1, 1, 1],
  ];
  return (
    <svg viewBox="0 0 200 160" className={className} aria-hidden>
      {rows.map((row, y) =>
        row.map((on, x) =>
          on ? (
            <g key={`${x}-${y}`} className="land-bob" style={d((x * 2 + y) * 350)}>
              <rect x={x * 50 + 2} y={y * 40 + 2} width="46" height="36" rx="3" className="fill-aqua-300" opacity={0.55 + ((x + y) % 3) * 0.2} />
              {[10, 20, 30].map((dx) => (
                <rect key={dx} x={x * 50 + 2 + dx} y={y * 40 + 8} width="2" height="24" className="fill-deep" opacity="0.18" />
              ))}
            </g>
          ) : null,
        ),
      )}
    </svg>
  );
}

/** Blue call-to-action band used at the bottom of every page. */
export function CtaBand({ title = "Send your first quote today.", text, primary }: { title?: string; text: string; primary: { label: string; href: string } }) {
  return (
    <section className={`${wrap} mt-24`}>
      <div data-reveal className="relative overflow-hidden rounded-2xl bg-iris-600 px-8 py-12 text-white sm:px-12">
        <div className="relative max-w-xl">
          <p className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-light leading-tight tracking-tight">{title}</p>
          <p className="mt-3 text-iris-100">{text}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href={primary.href} className={btnAqua}>{primary.label}</Link>
            <a href={mailto()} className={btnGhostDark}>Email us</a>
          </div>
        </div>
        <ContainerStack className="absolute -bottom-6 right-8 hidden w-60 opacity-80 md:block lg:w-72" />
      </div>
    </section>
  );
}

/** A shipping carton with its label: the mark. */
export function Mark({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M3 7.5 12 12l9-4.5M12 12v9" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <rect x="14.5" y="13" width="4" height="3" rx="0.5" className="fill-aqua-300" transform="rotate(-27 16.5 14.5)" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className={`flex items-center gap-2 text-lg font-medium tracking-tight ${light ? "text-white" : "text-deep"}`}>
      <span className={`flex size-8 items-center justify-center rounded-lg ${light ? "bg-white/15" : "bg-iris-600 text-white"}`}><Mark /></span>
      {APP_NAME}
    </Link>
  );
}
