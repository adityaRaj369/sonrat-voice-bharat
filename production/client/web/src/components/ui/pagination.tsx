"use client";

import { ChevronsLeft, ChevronsRight, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Select } from "./select";

type PaginationProps = {
  page: number;
  pageSize: number;
  hasNextPage: boolean;
  onPageSizeChange: (value: number) => void;
  onFirst: () => void;
  onPrevious: () => void;
  onNext: () => void;
};

export function Pagination({
  page,
  pageSize,
  hasNextPage,
  onPageSizeChange,
  onFirst,
  onPrevious,
  onNext,
}: PaginationProps) {
  const disabledPrevious = page === 0;

  const iconClass = "h-3.5 w-3.5";
  const buttonClass =
    "inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-30 sm:h-7 sm:w-7";

  return (
    <div className="flex flex-nowrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2 text-[13px] sm:justify-end sm:gap-6 sm:px-6 sm:py-2.5">
      <label className="flex items-center gap-2 font-medium text-muted-foreground">
        <span className="sr-only sm:not-sr-only">Rows per page</span>
        <Select
          className="h-7 w-auto min-w-16 px-2 py-0.5 text-[13px] font-bold"
          value={String(pageSize)}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
          aria-label="Rows per page"
        >
          {[10, 20, 50].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </Select>
      </label>
        <span className="font-medium text-muted-foreground">
        Page <strong className="text-foreground">{page + 1}</strong>
      </span>
      <div className="flex items-center gap-1">
        <button type="button" className={cn(buttonClass)} onClick={onFirst} disabled={disabledPrevious} aria-label="First page">
          <ChevronsLeft className={iconClass} />
        </button>
        <button type="button" className={cn(buttonClass)} onClick={onPrevious} disabled={disabledPrevious} aria-label="Previous page">
          <ChevronLeft className={iconClass} />
        </button>
        <button type="button" className={cn(buttonClass)} onClick={onNext} disabled={!hasNextPage} aria-label="Next page">
          <ChevronRight className={iconClass} />
        </button>
        <button type="button" className={cn(buttonClass)} onClick={onNext} disabled={!hasNextPage} aria-label="Last page">
          <ChevronsRight className={iconClass} />
        </button>
      </div>
    </div>
  );
}
