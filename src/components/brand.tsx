import { Leaf } from "lucide-react";
import { cn } from "@/lib/utils";

export function Brand({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="flex size-9 items-center justify-center rounded-[12px] bg-primary text-primary-foreground shadow-sm">
        <Leaf className="size-[18px]" strokeWidth={2.4} />
      </span>
      {!compact && (
        <span className="text-[17px] font-semibold tracking-[-0.02em]">
          Tracker<span className="text-primary">.</span>
        </span>
      )}
    </div>
  );
}
