"use client";

import React, { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import cx from "@/utils/cx";
import { SkeletonBlock } from "@/components/common/skeletons";
import DataTableActionMenu, {
  type DataTableActionItem,
  type DataTableActionMenuProps,
} from "./DataTableActionMenu";
import TableContainer, { type TableContainerProps } from "./TableContainer";

export { DataTableActionMenu, TableContainer };
export type { DataTableActionItem, DataTableActionMenuProps, TableContainerProps };

export type DataTableSortState = {
  key: string;
  direction: "asc" | "desc";
} | null;

export type DataTableColumn<T = any> = {
  key: string;
  label?: ReactNode;
  width?: string | number;
  minWidth?: string | number;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  sticky?: boolean;
  stickyLeft?: string | number;
  stickyShadow?: boolean;
  mobilePrimary?: boolean;
  mobileHidden?: boolean;
  renderCell?: (row: T, rowIndex: number) => ReactNode;
};

export type DataTableProps<T = any> = {
  columns?: DataTableColumn<T>[];
  data?: T[];
  rowKey?: string | ((row: T, index: number) => string | number);
  loading?: boolean;
  loadingState?: ReactNode;
  loadingCellClassName?: string;
  emptyState?: ReactNode;
  onRowClick?: (row: T) => void;
  rowActions?: ReactNode | ((row: T) => ReactNode);
  rowClassName?: string | ((row: T, rowIndex: number) => string);
  sortState?: DataTableSortState;
  onSortChange?: (next: DataTableSortState) => void;
  clientSort?: boolean;
  highlightRow?: string | number | null;
  onHighlightComplete?: () => void;
};

const ROW_HEIGHT_PX = 38;
const OVERSCAN_COUNT = 8;

export default function DataTable<T extends Record<string, any> = any>({
  columns = [],
  data = [],
  rowKey = (row, index) => row?.id ?? row?._id ?? index,
  loading = false,
  loadingState = null,
  loadingCellClassName = "px-6 py-14 text-center",
  emptyState = <div className="text-sm font-medium text-muted-foreground italic">No results.</div>,
  onRowClick,
  rowActions,
  rowClassName,
  sortState,
  onSortChange,
  clientSort = false,
  highlightRow,
  onHighlightComplete,
}: DataTableProps<T>) {
  const [openSortKey, setOpenSortKey] = useState<string | null>(null);
  const [activeHighlightRow, setActiveHighlightRow] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [isScrolledX, setIsScrolledX] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600);

  // ResizeObserver to detect visible container height for window virtualization
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setContainerHeight(el.clientHeight || 600);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.height > 0) {
          setContainerHeight(entry.contentRect.height);
        }
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const target = event.currentTarget;
    setIsScrolledX((target?.scrollLeft || 0) > 0);
    setScrollTop(target?.scrollTop || 0);
  };

  // When highlightRow is set, attempt to scroll and then call onHighlightComplete
  useEffect(() => {
    if (!highlightRow) return undefined;
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 25;
    const retryDelayMs = 80;
    let blinkTimer: number | null = null;
    let retryTimer: number | null = null;

    const finish = () => {
      if (cancelled) return;
      setActiveHighlightRow(null);
      if (typeof onHighlightComplete === "function") {
        onHighlightComplete();
      }
    };

    const startBlink = (id: string) => {
      if (cancelled) return;
      setActiveHighlightRow(id);
      let count = 0;
      blinkTimer = window.setInterval(() => {
        count += 1;
        setActiveHighlightRow((prev) => (prev === null ? id : null));
        if (count >= 6) {
          if (blinkTimer != null) window.clearInterval(blinkTimer);
          blinkTimer = null;
          finish();
        }
      }, 450);
    };

    const tryScroll = () => {
      if (cancelled) return;
      try {
        const candidates = Array.from(
          document.querySelectorAll<HTMLElement>(`[data-row-key='${String(highlightRow)}']`),
        );
        const el = candidates.find((candidate) => candidate.offsetParent !== null);
        if (el && typeof el.scrollIntoView === "function") {
          el.scrollIntoView({ block: "center", behavior: "smooth" });
          startBlink(String(highlightRow));
          return;
        }
      } catch {
        // ignore
      }

      attempts += 1;
      if (attempts < maxAttempts) {
        retryTimer = window.setTimeout(tryScroll, retryDelayMs);
      } else {
        finish();
      }
    };

    retryTimer = window.setTimeout(tryScroll, 80);
    return () => {
      cancelled = true;
      if (retryTimer != null) clearTimeout(retryTimer);
      if (blinkTimer != null) clearInterval(blinkTimer);
    };
  }, [highlightRow, onHighlightComplete]);

  useEffect(() => {
    const handleClickAway = (event: MouseEvent) => {
      if (!openSortKey) return;
      const target = event.target as Element | null;
      if (target?.closest?.(".dt-sort-menu")) return;
      setOpenSortKey(null);
    };
    window.addEventListener("click", handleClickAway, true);
    return () => window.removeEventListener("click", handleClickAway, true);
  }, [openSortKey]);

  const sortedData = useMemo(() => {
    if (typeof onSortChange === "function" && !clientSort) return data;
    if (!sortState?.key || !sortState?.direction) return data;
    const { key, direction } = sortState;
    const factor = direction === "desc" ? -1 : 1;
    return [...data].sort((a, b) => {
      const va = a?.[key];
      const vb = b?.[key];
      if (va === vb) return 0;
      if (va == null) return -1 * factor;
      if (vb == null) return 1 * factor;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * factor;
      const sa = String(va).toLowerCase();
      const sb = String(vb).toLowerCase();
      if (sa === sb) return 0;
      return sa > sb ? factor : -factor;
    });
  }, [clientSort, data, sortState, onSortChange]);

  // Virtualization window calculation for enterprise scale
  const isVirtualized = sortedData.length > 50;
  const { startIndex, topSpacerHeight, bottomSpacerHeight, visibleRows } = useMemo(() => {
    if (!isVirtualized) {
      return {
        startIndex: 0,
        topSpacerHeight: 0,
        bottomSpacerHeight: 0,
        visibleRows: sortedData,
      };
    }
    const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT_PX) - OVERSCAN_COUNT);
    const visibleCount = Math.ceil(containerHeight / ROW_HEIGHT_PX) + 2 * OVERSCAN_COUNT;
    const end = Math.min(sortedData.length, start + visibleCount);
    return {
      startIndex: start,
      topSpacerHeight: start * ROW_HEIGHT_PX,
      bottomSpacerHeight: (sortedData.length - end) * ROW_HEIGHT_PX,
      visibleRows: sortedData.slice(start, end),
    };
  }, [isVirtualized, sortedData, scrollTop, containerHeight]);

  const renderCell = (column: DataTableColumn<T>, row: T, rowIndex: number) => {
    if (typeof column.renderCell === "function") {
      return column.renderCell(row, rowIndex);
    }
    return row?.[column.key];
  };

  const rowsEmpty = !loading && data.length === 0;

  const mobileColumns = useMemo(() => {
    const visible = columns.filter(
      (column) =>
        !column.mobileHidden &&
        column.label !== undefined &&
        column.label !== null,
    );
    const primaryIndex = visible.findIndex((column) => column.mobilePrimary);
    if (primaryIndex <= 0) return visible;
    return [visible[primaryIndex]!, ...visible.filter((_, index) => index !== primaryIndex)];
  }, [columns]);

  const getRowKey = (row: T, rowIndex: number) =>
    typeof rowKey === "function"
      ? rowKey(row, rowIndex)
      : (row?.[rowKey] as string | number) ?? rowIndex;

  const totalColumnsWidth = useMemo(() => {
    let total = 0;
    columns.forEach((col) => {
      const w = col.width || col.minWidth;
      if (w) {
        const num = typeof w === "number" ? w : parseInt(String(w), 10);
        if (!isNaN(num)) total += num;
      }
    });
    if (rowActions) total += 44;
    return total;
  }, [columns, rowActions]);

  const lastStickyKey = useMemo(() => {
    let key: string | null = null;
    columns.forEach((column) => {
      if (column.sticky) key = column.key;
    });
    return key;
  }, [columns]);

  const getColumnStyle = (column: DataTableColumn<T>): CSSProperties => {
    const style: CSSProperties = {};
    if (column.width) {
      style.width = column.width;
      style.maxWidth = column.width;
    }
    if (column.minWidth) {
      style.minWidth = column.minWidth;
    } else if (column.width) {
      style.minWidth = column.width;
    }
    if (column.sticky) {
      const leftValue = column.stickyLeft;
      style.left = typeof leftValue === "number" ? `${leftValue}px` : leftValue || 0;
    }
    const showShadow = column.stickyShadow || (column.sticky && column.key === lastStickyKey);
    if (showShadow && isScrolledX) {
      style.boxShadow = "8px 0 12px -6px rgba(0, 0, 0, 0.45)";
    }
    return style;
  };

  const renderSkeletonRows = () =>
    Array.from({ length: 8 }).map((_, rowIndex) => (
      <tr key={`skeleton-${rowIndex}`} className="border-b border-border/50">
        {columns.map((column) => (
          <td
            key={`skeleton-${rowIndex}-${column.key}`}
            className="border-b border-border/50 px-3 py-2 align-middle"
            style={getColumnStyle(column)}
          >
            <SkeletonBlock className="h-6 w-full rounded-md" />
          </td>
        ))}
        {rowActions ? (
          <td className="sticky right-0 z-20 w-[44px] min-w-[44px] max-w-[44px] border-b border-border/50 px-1 py-2 align-middle bg-card">
            <SkeletonBlock className="h-6 w-full rounded-md" />
          </td>
        ) : null}
      </tr>
    ));

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-card text-foreground">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 overflow-hidden md:overflow-x-auto md:overflow-y-auto"
      >
        <div className="h-full overflow-y-auto overscroll-contain bg-background px-3 py-3 md:hidden">
          {columns.some((column) => column.sortable) && onSortChange ? (
            <div
              className="-mx-3 mb-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              aria-label="Sort records"
            >
              {columns
                .filter((column) => column.sortable)
                .map((column) => {
                  const direction = sortState?.key === column.key ? sortState.direction : null;
                  return (
                    <button
                      key={`mobile-sort-${column.key}`}
                      type="button"
                      className={cx(
                        "inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition active:scale-[0.97]",
                        direction
                          ? "border-primary/40 bg-primary/15 text-primary"
                          : "border-border bg-card text-muted-foreground",
                      )}
                      onClick={() =>
                        onSortChange(
                          direction === "asc"
                            ? { key: column.key, direction: "desc" }
                            : direction === "desc"
                              ? null
                              : { key: column.key, direction: "asc" },
                        )
                      }
                    >
                      <span>{column.label}</span>
                      <span aria-hidden="true">{direction === "asc" ? "↑" : direction === "desc" ? "↓" : "↕"}</span>
                    </button>
                  );
                })}
            </div>
          ) : null}

          {loading ? (
            loadingState ? (
              <div className={loadingCellClassName}>{loadingState}</div>
            ) : (
              <div className="space-y-3" aria-label="Loading records">
                {Array.from({ length: 5 }).map((_, index) => (
                  <div key={`mobile-skeleton-${index}`} className="rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
                    <SkeletonBlock className="mb-4 h-6 w-2/3 rounded-md" />
                    <div className="grid grid-cols-2 gap-3">
                      <SkeletonBlock className="h-10 rounded-md" />
                      <SkeletonBlock className="h-10 rounded-md" />
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : rowsEmpty ? (
            <div className="grid min-h-[45dvh] place-items-center px-5 text-center">{emptyState}</div>
          ) : (
            <div className="space-y-3 pb-2">
              {sortedData.map((row, rowIndex) => {
                const key = getRowKey(row, rowIndex);
                const clickable = typeof onRowClick === "function";
                const extraClass = typeof rowClassName === "function" ? rowClassName(row, rowIndex) : rowClassName || "";
                const isHighlighted =
                  activeHighlightRow !== undefined &&
                  activeHighlightRow !== null &&
                  String(key) === String(activeHighlightRow);

                return (
                  <article
                    key={`mobile-${key}`}
                    data-row-key={key}
                    className={cx(
                      "relative overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-[0_1px_2px_rgba(0,0,0,0.18)] transition active:scale-[0.995]",
                      clickable && "cursor-pointer",
                      isHighlighted && "border-amber-400/60 bg-amber-500/10",
                      extraClass,
                    )}
                    onClick={() => (clickable ? onRowClick?.(row) : undefined)}
                    onKeyDown={(event) => {
                      if (!clickable || (event.key !== "Enter" && event.key !== " ")) return;
                      event.preventDefault();
                      onRowClick?.(row);
                    }}
                    role={clickable ? "button" : undefined}
                    tabIndex={clickable ? 0 : undefined}
                  >
                    {rowActions ? (
                      <div className="absolute right-2 top-2 z-10" onClick={(event) => event.stopPropagation()}>
                        {typeof rowActions === "function" ? rowActions(row) : rowActions}
                      </div>
                    ) : null}
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                      {mobileColumns.map((column, columnIndex) => (
                        <div
                          key={`${key}-mobile-${column.key}`}
                          className={cx(
                            "min-w-0",
                            columnIndex === 0 && "col-span-2 border-b border-border/60 pb-3 pr-10",
                          )}
                        >
                          <dt className="mb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                            {column.label}
                          </dt>
                          <dd
                            className={cx(
                              "min-w-0 break-words text-[13px] font-medium leading-5 text-foreground",
                              columnIndex === 0 && "text-[15px] font-semibold leading-6",
                              column.align === "right" && "text-right",
                              column.align === "center" && "text-center",
                            )}
                          >
                            {renderCell(column, row, rowIndex)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="hidden w-full min-w-full md:block">
          <table
            className="w-full min-w-full table-fixed border-separate border-spacing-0"
            style={{ minWidth: totalColumnsWidth > 0 ? `${totalColumnsWidth}px` : "100%" }}
          >
            <thead className="sticky top-0 z-30">
              <tr className="bg-card shadow-sm">
                {columns.map((column, colIndex) => {
                  const currentSort = sortState?.key === column.key ? sortState.direction : null;
                  const isFirstCol = colIndex === 0;
                  return (
                    <th
                      key={column.key}
                      className={cx(
                        "sticky top-0 z-30 border-b border-border/80 bg-card px-3 py-2 text-left text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground/75 whitespace-nowrap overflow-hidden text-ellipsis",
                        column.align === "right" && "text-right",
                        column.align === "center" && "text-center",
                        column.sticky && "z-40 shadow-sm",
                      )}
                      style={getColumnStyle(column)}
                    >
                      <div className="flex items-center gap-1">
                        {column.sortable ? (
                          <button
                            type="button"
                            className="flex items-center gap-1 text-left uppercase tracking-wider text-[10.5px] font-semibold text-muted-foreground/75 hover:text-foreground transition-colors cursor-pointer"
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              setOpenSortKey((prev) => (prev === column.key ? null : column.key));
                            }}
                          >
                            <span>{column.label}</span>
                            <svg className="h-3 w-3 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                            </svg>
                          </button>
                        ) : (
                          <span className="uppercase tracking-wider text-[10.5px] font-semibold text-muted-foreground/75">
                            {column.label}
                          </span>
                        )}
                        {column.sortable && (
                          <div className="relative dt-sort-menu">
                            {openSortKey === column.key ? (
                              <div
                                className={`absolute z-50 mt-1 w-44 overflow-hidden rounded-xl border border-border bg-card shadow-xl ${
                                  isFirstCol ? "left-full ml-2" : "right-0"
                                }`}
                              >
                                <button
                                  type="button"
                                  className={cx(
                                    "w-full px-3 py-2 text-left text-[11px] font-semibold flex items-center gap-2",
                                    currentSort === "asc"
                                      ? "bg-muted text-foreground"
                                      : "text-foreground hover:bg-muted",
                                  )}
                                  onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onSortChange?.({ key: column.key, direction: "asc" });
                                    setOpenSortKey(null);
                                  }}
                                >
                                  <span className="inline-flex h-4 w-4 items-center justify-center text-[12px]">↑</span>
                                  Sort ascending
                                </button>
                                <button
                                  type="button"
                                  className={cx(
                                    "w-full px-3 py-2 text-left text-[11px] font-semibold flex items-center gap-2",
                                    currentSort === "desc"
                                      ? "bg-muted text-foreground"
                                      : "text-foreground hover:bg-muted",
                                  )}
                                  onClick={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    onSortChange?.({ key: column.key, direction: "desc" });
                                    setOpenSortKey(null);
                                  }}
                                >
                                  <span className="inline-flex h-4 w-4 items-center justify-center text-[12px]">↓</span>
                                  Sort descending
                                </button>
                                {currentSort ? (
                                  <button
                                    type="button"
                                    className="flex w-full items-center gap-2 border-t border-border px-3 py-2 text-left text-[11px] font-semibold text-muted-foreground hover:bg-muted"
                                    onClick={(event) => {
                                      event.preventDefault();
                                      event.stopPropagation();
                                      onSortChange?.(null);
                                      setOpenSortKey(null);
                                    }}
                                  >
                                    <span className="inline-flex h-4 w-4 items-center justify-center text-[12px]">⟳</span>
                                    Reset order
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        )}
                      </div>
                    </th>
                  );
                })}
                {rowActions ? (
                  <th className="sticky top-0 right-0 z-40 w-[44px] min-w-[44px] max-w-[44px] border-b border-border/70 bg-card px-1 py-2.5 shadow-sm text-right" />
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-transparent">
              {loading ? (
                loadingState ? (
                  <tr>
                    <td colSpan={columns.length + (rowActions ? 1 : 0)} className={loadingCellClassName}>
                      {loadingState}
                    </td>
                  </tr>
                ) : (
                  renderSkeletonRows()
                )
              ) : rowsEmpty ? (
                <tr>
                  <td colSpan={columns.length + (rowActions ? 1 : 0)} className="px-6 py-16 text-center">
                    {emptyState}
                  </td>
                </tr>
              ) : (
                <>
                  {topSpacerHeight > 0 && (
                    <tr style={{ height: `${topSpacerHeight}px` }} aria-hidden="true">
                      <td colSpan={columns.length + (rowActions ? 1 : 0)} />
                    </tr>
                  )}
                  {visibleRows.map((row, index) => {
                    const rowIndex = startIndex + index;
                    const key = getRowKey(row, rowIndex);
                    const clickable = typeof onRowClick === "function";
                    const extraClass = typeof rowClassName === "function" ? rowClassName(row, rowIndex) : rowClassName || "";
                    const isHighlighted =
                      activeHighlightRow !== undefined &&
                      activeHighlightRow !== null &&
                      String(key) === String(activeHighlightRow);
                    const highlightClass = isHighlighted ? "is-highlighted" : "";

                    return (
                      <tr
                        key={key}
                        data-row-key={key}
                        className={cx(
                          "group transition-colors hover:bg-muted/40",
                          clickable && "cursor-pointer",
                          extraClass,
                          highlightClass,
                        )}
                        onClick={() => (clickable ? onRowClick?.(row) : undefined)}
                      >
                        {columns.map((column) => (
                          <td
                            key={`${key}-${column.key}`}
                            className={cx(
                              "border-b border-border/50 px-3 py-2 align-middle text-[12px] font-medium text-foreground overflow-hidden group-[.is-highlighted]:bg-amber-500/20 group-[.is-highlighted]:text-foreground",
                              column.align === "right" && "text-right",
                              column.align === "center" && "text-center",
                              column.sticky && "sticky z-20 bg-card group-hover:bg-muted/40 transition-colors group-[.is-highlighted]:bg-amber-500/20",
                            )}
                            style={getColumnStyle(column)}
                          >
                            {renderCell(column, row, rowIndex)}
                          </td>
                        ))}
                        {rowActions ? (
                          <td className="sticky right-0 z-20 w-[44px] min-w-[44px] max-w-[44px] border-b border-border/50 bg-card px-1 py-2 text-right align-middle group-hover:bg-muted/40 group-[.is-highlighted]:bg-amber-500/20 transition-colors">
                            <div className="flex justify-end gap-1">
                              {typeof rowActions === "function" ? rowActions(row) : rowActions}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                  {bottomSpacerHeight > 0 && (
                    <tr style={{ height: `${bottomSpacerHeight}px` }} aria-hidden="true">
                      <td colSpan={columns.length + (rowActions ? 1 : 0)} />
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
