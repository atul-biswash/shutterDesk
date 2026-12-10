import { formatGB, storagePercent } from "@/lib/gallery";
import { cn } from "@/lib/utils";

export function StorageMeter({
  used,
  limit,
  className,
}: {
  used: number;
  limit: number;
  className?: string;
}) {
  const percent = storagePercent(used, limit);
  const tone =
    percent >= 90 ? "bg-red-expense" : percent >= 75 ? "bg-amber-dim" : "bg-amber";

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
          Photo Storage
        </p>
        <p className="text-xs font-sans text-text-secondary">
          <span className="text-text-primary font-medium">{formatGB(used)}</span>
          {" / "}
          {formatGB(limit)} used
        </p>
      </div>
      <div
        className="h-2 rounded-full bg-surface-raised border border-border-subtle overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-label="Photo storage used"
      >
        <div
          className={cn("h-full rounded-full transition-all duration-500", tone)}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-[11px] font-sans text-text-muted">
        {percent >= 100
          ? "Storage is full. Delete photos from older galleries to upload more."
          : `${percent}% of your studio's storage`}
      </p>
    </div>
  );
}
