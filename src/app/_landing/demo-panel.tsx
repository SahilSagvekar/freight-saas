import { FreightDemo } from "./freight-demo";
import { Chip } from "./ui";

/** The interactive demo on a gridded blue panel. Also used on How it works. */
export function DemoPanel() {
  return (
    <div className="relative overflow-hidden rounded-2xl bg-iris-600 p-4 sm:p-10">
      <div aria-hidden className="land-grid absolute inset-0 opacity-25 [background-image:linear-gradient(to_right,rgb(255_255_255/0.25)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.25)_1px,transparent_1px)] [background-size:48px_48px]" />
      <div aria-hidden className="land-drift absolute -right-24 -top-24 size-80 rounded-full bg-aqua-300/30 blur-3xl" />
      <div aria-hidden className="land-drift-slow absolute -bottom-28 -left-20 size-72 rounded-full bg-white/10 blur-3xl" />
      <div className="relative mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-[1fr_30rem]">
        <div className="hidden text-white lg:block">
          <Chip tone="dark">Interactive demo</Chip>
          <p className="mt-4 text-3xl font-light leading-tight tracking-tight">Click through a real job, from inquiry to labels.</p>
          <p className="mt-4 text-iris-100">Pick air, ocean or road and step through it. This is the actual product, with sample data.</p>
        </div>
        <div className="rounded-xl bg-white shadow-[0_30px_80px_-30px_rgb(12_31_61/0.6)] transition-transform duration-500 hover:-translate-y-1 motion-reduce:transition-none">
          <FreightDemo />
        </div>
      </div>
    </div>
  );
}
