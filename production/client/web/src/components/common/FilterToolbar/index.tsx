"use client";

import React, {
  forwardRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
} from "react";
import { ChevronDown, RefreshCw, RotateCcw, Search, X } from "lucide-react";
import cx from "@/utils/cx";

export type FilterToolbarProps = HTMLAttributes<HTMLDivElement> & {
  children: React.ReactNode;
  summary?: React.ReactNode;
  rightActions?: React.ReactNode;
  onSubmit?: (e?: React.FormEvent) => void;
  className?: string;
};

/**
 * FilterToolbar - Standardized top filter strip across all Sonrat routes.
 * Guarantees exact padding, border, alignment, and height consistency.
 */
export function FilterToolbar({
  children,
  summary,
  rightActions,
  onSubmit,
  className,
  ...props
}: FilterToolbarProps) {
  const content = (
    <div className="flex items-center gap-2 flex-wrap flex-1 min-w-0">
      {children}
    </div>
  );

  return (
    <div
      className={cx("shrink-0 border-b border-border px-3 py-2 sm:px-6", className)}
      {...props}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 py-2">
        {onSubmit ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit(e);
            }}
            className="flex items-center gap-2 flex-wrap flex-1 min-w-0"
          >
            {children}
          </form>
        ) : (
          content
        )}
        {rightActions && (
          <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">{rightActions}</div>
        )}
      </div>
      {summary !== undefined && summary !== null && (
        <div className="pb-1 pt-1 text-[12px] font-medium text-muted-foreground">
          {summary}
        </div>
      )}
    </div>
  );
}

export type FilterToolbarGroupProps = HTMLAttributes<HTMLDivElement>;

export function FilterToolbarGroup({ className, ...props }: FilterToolbarGroupProps) {
  return (
    <div className={cx("flex items-center gap-2 flex-wrap", className)} {...props} />
  );
}

export type FilterToolbarSearchProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  onClear?: () => void;
  containerClassName?: string;
};

export const FilterToolbarSearch = forwardRef<HTMLInputElement, FilterToolbarSearchProps>(
  ({ className, containerClassName, value, onClear, placeholder = "Search...", ...props }, ref) => {
    const hasValue = Boolean(value);

    return (
      <div className={cx("relative min-w-0 flex-[1_1_100%] sm:min-w-[200px] sm:max-w-xs", containerClassName)}>
        <Search
          size={14}
          className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
        />
        <input
          ref={ref}
          value={value}
          placeholder={placeholder}
          className={cx(
            "h-11 w-full rounded-lg border border-border bg-card/60 pl-9 pr-7 text-[12px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-border transition-all sm:h-8",
            className,
          )}
          autoComplete="off"
          spellCheck={false}
          {...props}
        />
        {hasValue && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors p-0.5 cursor-pointer"
            tabIndex={-1}
            aria-label="Clear search"
          >
            <X size={12} />
          </button>
        )}
      </div>
    );
  },
);
FilterToolbarSearch.displayName = "FilterToolbarSearch";

export type FilterToolbarSelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  options?: Array<{ value: string; label: string }>;
  containerClassName?: string;
};

export const FilterToolbarSelect = forwardRef<HTMLSelectElement, FilterToolbarSelectProps>(
  ({ className, containerClassName, children, options, ...props }, ref) => {
    return (
      <div className={cx("relative inline-flex min-w-0 flex-1 items-center sm:flex-none", containerClassName)}>
        <select
          ref={ref}
          className={cx(
            "h-11 w-full appearance-none rounded-lg border border-border bg-card/60 pl-3 pr-8 text-[11px] font-bold text-muted-foreground outline-none focus:border-border transition-colors cursor-pointer hover:border-border hover:text-foreground sm:h-8 sm:w-auto",
            className,
          )}
          {...props}
        >
          {options
            ? options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))
            : children}
        </select>
        <ChevronDown
          size={12}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
      </div>
    );
  },
);
FilterToolbarSelect.displayName = "FilterToolbarSelect";

export type FilterToolbarTabsProps = HTMLAttributes<HTMLDivElement>;

export function FilterToolbarTabs({ className, children, ...props }: FilterToolbarTabsProps) {
  return (
    <div
      className={cx("flex h-11 max-w-full shrink-0 items-center overflow-x-auto rounded-lg border border-border bg-muted/40 p-0.5 sm:h-8", className)}
      {...props}
    >
      {children}
    </div>
  );
}

export type FilterToolbarTabButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  icon?: React.ReactNode;
};

export function FilterToolbarTabButton({
  active = false,
  icon,
  className,
  children,
  ...props
}: FilterToolbarTabButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer sm:h-7",
        active
          ? "bg-card text-foreground shadow-xs border border-border/50"
          : "text-muted-foreground hover:text-foreground",
        className,
      )}
      {...props}
    >
      {icon}
      {children}
    </button>
  );
}

export type FilterToolbarRefreshProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  isFetching?: boolean;
  label?: string;
};

export function FilterToolbarRefresh({
  isFetching = false,
  label = "Refresh",
  className,
  ...props
}: FilterToolbarRefreshProps) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center gap-1.5 h-11 px-3 rounded-lg border border-border bg-card/60 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/50 transition-colors shadow-xs cursor-pointer sm:h-8",
        className,
      )}
      {...props}
    >
      <RefreshCw size={12} className={isFetching ? "animate-spin" : ""} />
      {label}
    </button>
  );
}

export type FilterToolbarResetProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label?: string;
};

export function FilterToolbarReset({
  label = "Reset",
  className,
  ...props
}: FilterToolbarResetProps) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex items-center gap-1.5 h-11 px-3 rounded-lg border border-border bg-card/60 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-border hover:bg-muted/50 transition-colors shadow-xs cursor-pointer sm:h-8",
        className,
      )}
      {...props}
    >
      <RotateCcw size={12} />
      {label}
    </button>
  );
}

export type FilterToolbarSummaryProps = {
  start?: number;
  end?: number;
  total?: number | string;
  label?: string;
  loading?: boolean;
};

export function FilterToolbarSummary({
  start,
  end,
  total,
  label,
  loading = false,
}: FilterToolbarSummaryProps) {
  if (loading) return null;
  return (
    <span>
      Showing <b>{start ?? 0}</b>–<b>{end ?? 0}</b> of <b>{total ?? 0}</b>
      {label ? ` ${label}` : ""}
    </span>
  );
}

export default FilterToolbar;
