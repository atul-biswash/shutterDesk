function Block({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-surface-raised ${className}`} />;
}

export function PageSkeleton() {
  return (
    <div className="flex-1 p-6 lg:p-8 space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Block className="h-3 w-24" />
        <Block className="h-8 w-64" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Block className="h-28" />
        <Block className="h-28" />
        <Block className="h-28" />
        <Block className="h-28" />
      </div>
      <div className="rounded-xl border border-border-subtle bg-surface p-4 space-y-3">
        <Block className="h-4 w-40" />
        <Block className="h-10 w-full" />
        <Block className="h-10 w-full" />
        <Block className="h-10 w-full" />
        <Block className="h-10 w-full" />
      </div>
    </div>
  );
}
