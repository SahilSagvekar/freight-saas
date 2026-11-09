/** Shown instantly while a page's data loads, so navigation feels immediate even when the database is slow. */
export default function Loading() {
  return (
    <div className="animate-pulse" role="status" aria-label="Loading">
      <div className="h-8 w-56 rounded-md bg-line" />
      <div className="mt-3 h-4 w-80 max-w-full rounded-md bg-line/70" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-line/60" />
        ))}
      </div>
      <div className="mt-8 h-64 rounded-xl bg-line/50" />
    </div>
  );
}
