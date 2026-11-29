"use client";

import React from "react";
import cx from "@/utils/cx";
import { ChevronDown } from "lucide-react";

type PaginationProps = {
  page?: number;
  totalPages?: number;
  pageSize?: number;
  pageSizeOptions?: number[];
  onFirst?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onLast?: () => void;
  onPageSizeChange?: (size: number) => void;
  supportsLast?: boolean;
};

/** SEAM reference Pagination — first/prev/next/last + rows-per-page. */
export default function Pagination({
  page = 0,
  totalPages = 1,
  pageSize = 10,
  pageSizeOptions = [10, 20, 50],
  onFirst,
  onPrev,
  onNext,
  onLast,
  onPageSizeChange,
  supportsLast = true,
}: PaginationProps) {
  const disabledPrev = page <= 0;
  const disabledNext = page >= totalPages - 1;

  return (
    <div className="flex flex-nowrap items-center justify-between gap-2 border-t border-border bg-card px-3 py-2 text-[12px] text-muted-foreground sm:justify-end sm:gap-8 sm:px-6 sm:py-2.5">
      <div className="flex items-center gap-2">
        <span className="sr-only font-medium text-muted-foreground sm:not-sr-only">Rows per page</span>
        <div className="relative inline-flex items-center">
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange?.(Number(e.target.value))}
          className="h-10 min-w-[58px] w-[58px] cursor-pointer appearance-none rounded-lg border border-border bg-card/60 pl-2.5 pr-6 py-0.5 text-[12px] font-medium text-foreground/90 focus:border-border focus:outline-none sm:h-7 sm:min-w-[54px] sm:w-[54px]"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt} className="bg-card text-foreground">
                {opt}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-muted-foreground" />
        </div>
      </div>

      <div className="flex items-center gap-1 font-medium text-muted-foreground">
        Page{" "}
        <span className="font-semibold text-foreground/90">
          {totalPages === 0 ? 0 : page + 1} / {totalPages || 1}
        </span>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onFirst}
          disabled={disabledPrev}
          className={cx(
            "flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card/60 transition-colors sm:h-7 sm:w-7",
            disabledPrev
              ? "cursor-not-allowed opacity-35 text-muted-foreground/60 border-border/40"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground active:bg-muted cursor-pointer",
          )}
          aria-label="First page"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="11 17 6 12 11 7" />
            <polyline points="18 17 13 12 18 7" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onPrev}
          disabled={disabledPrev}
          className={cx(
            "flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card/60 transition-colors sm:h-7 sm:w-7",
            disabledPrev
              ? "cursor-not-allowed opacity-35 text-muted-foreground/60 border-border/40"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground active:bg-muted cursor-pointer",
          )}
          aria-label="Previous page"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={disabledNext}
          className={cx(
            "flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card/60 transition-colors sm:h-7 sm:w-7",
            disabledNext
              ? "cursor-not-allowed opacity-35 text-muted-foreground/60 border-border/40"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground active:bg-muted cursor-pointer",
          )}
          aria-label="Next page"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
        <button
          type="button"
          onClick={onLast}
          disabled={disabledNext || !supportsLast}
          className={cx(
            "flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card/60 transition-colors sm:h-7 sm:w-7",
            disabledNext || !supportsLast
              ? "cursor-not-allowed opacity-35 text-muted-foreground/60 border-border/40"
              : "text-muted-foreground hover:bg-muted/50 hover:text-foreground active:bg-muted cursor-pointer",
          )}
          aria-label="Last page"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="13 17 18 12 13 7" />
            <polyline points="6 17 11 12 6 7" />
          </svg>
        </button>
      </div>
    </div>
  );
}
