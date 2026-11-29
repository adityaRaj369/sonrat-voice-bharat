"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Copy, EllipsisVertical, Pencil, Trash2, Bot, Play, Pause, PhoneCall, ArrowRight } from "lucide-react";
import DataTable, { type DataTableColumn } from "@/components/common/DataTable";
import HoverCard from "@/components/common/HoverCard";
import StatusPill from "@/components/ui/StatusPill";
import { formatDate } from "@/lib/utils";
import type { Campaign } from "@/lib/types";
import type { SalesSortState } from "../hooks/useSalesNewData";

const rowKey = (row: Campaign) => row?.id;

export type SalesNewTableProps = {
  rows?: Campaign[];
  loading?: boolean;
  bookmarks?: any[];
  onToggleBookmark?: (row: Campaign) => void;
  onEdit?: (row: Campaign) => void;
  onClone?: (row: Campaign) => void;
  onDelete?: (row: Campaign) => void;
  onToggleStatus?: (row: Campaign) => void;
  canEdit?: boolean;
  canClone?: boolean;
  canDelete?: boolean;
  canStart?: boolean;
  canPause?: boolean;
  cloneBusyId?: string | null;
  deleteBusyId?: string | null;
  highlightRow?: string | null;
  onHighlightComplete?: () => void;
  sortState?: SalesSortState;
  onSortChange?: (next: SalesSortState) => void;
};

const SalesNewTable = memo(function SalesNewTable({
  rows = [],
  loading = false,
  bookmarks = [],
  onToggleBookmark,
  onEdit,
  onClone,
  onDelete,
  onToggleStatus,
  canEdit = true,
  canClone = true,
  canDelete = true,
  canStart = true,
  canPause = true,
  cloneBusyId,
  deleteBusyId,
  highlightRow,
  onHighlightComplete,
  sortState,
  onSortChange,
}: SalesNewTableProps) {
  const [openRowMenu, setOpenRowMenu] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [hoverCard, setHoverCard] = useState<{
    row: Campaign;
    rect: DOMRect;
  } | null>(null);
  const [hoverPinned, setHoverPinned] = useState(false);
  const [hoverCopiedId, setHoverCopiedId] = useState<string | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);
  const hoverCopyTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
      if (hoverCopyTimer.current) window.clearTimeout(hoverCopyTimer.current);
    };
  }, []);

  const closeHoverSoon = useCallback(() => {
    if (hoverPinned) return;
    if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
    hoverCloseTimer.current = window.setTimeout(() => setHoverCard(null), 300);
  }, [hoverPinned]);

  const keepHoverOpen = useCallback(() => {
    if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
  }, []);

  const handleMouseEnter = useCallback(
    (event: React.MouseEvent<HTMLDivElement>, row: Campaign) => {
      keepHoverOpen();
      const rect = event.currentTarget.getBoundingClientRect();
      setHoverPinned(false);
      setHoverCard({ row, rect });
    },
    [keepHoverOpen],
  );

  const handleHoverCopy = useCallback((value: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      navigator.clipboard.writeText(value || "");
      setHoverCopiedId(value);
      if (hoverCopyTimer.current) clearTimeout(hoverCopyTimer.current);
      hoverCopyTimer.current = window.setTimeout(() => {
        setHoverCopiedId(null);
      }, 1500);
    } catch {}
  }, []);

  const isBookmarked = useCallback(
    (row: Campaign) => {
      return (bookmarks || []).some(
        (b) => b?.id === row.id || b?._id === row.id || b?.key === row.name,
      );
    },
    [bookmarks],
  );

  const handleBookmarkClick = useCallback(
    (event: React.MouseEvent, row: Campaign) => {
      event.preventDefault();
      event.stopPropagation();
      onToggleBookmark?.(row);
    },
    [onToggleBookmark],
  );

  useEffect(() => {
    if (!openRowMenu) return undefined;
    const closeMenu = () => setOpenRowMenu(null);
    const handlePointerDownAway = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest?.('[data-sales-actions-menu="true"]') ||
        target?.closest?.('[data-sales-actions-trigger="true"]')
      ) {
        return;
      }
      closeMenu();
    };

    window.addEventListener("pointerdown", handlePointerDownAway);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDownAway);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [openRowMenu]);

  const activeRowForMenu = useMemo(() => {
    if (!openRowMenu) return null;
    return rows.find((r) => rowKey(r) === openRowMenu) || null;
  }, [openRowMenu, rows]);

  const columns: DataTableColumn<Campaign>[] = useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        width: "120px",
        sticky: true,
        stickyLeft: "0px",
        renderCell: (row) => {
          const isRunning = row.status === "RUNNING";
          const label = isRunning
            ? "Running"
            : row.status === "PAUSED"
              ? "Paused"
              : row.status === "COMPLETED"
                ? "Done"
                : row.status === "CANCELLED"
                  ? "Cancelled"
                  : "Draft";
          return <StatusPill value={isRunning} trueLabel="Running" falseLabel={label} />;
        },
      },
      {
        key: "name",
        label: "Sale Campaign",
        mobilePrimary: true,
        width: "210px",
        sortable: true,
        sticky: true,
        stickyLeft: "120px",
        renderCell: (row) => (
          <div
            className="flex items-center gap-2"
            onMouseEnter={(e) => handleMouseEnter(e, row)}
            onMouseLeave={closeHoverSoon}
          >
            <button
              type="button"
              onClick={(event) => handleBookmarkClick(event, row)}
              className={`shrink-0 text-muted-foreground hover:text-foreground ${
                isBookmarked(row) ? "text-foreground" : ""
              } relative group/bookmark`}
            >
              <Bookmark size={14} className={isBookmarked(row) ? "fill-foreground text-foreground" : ""} />
              <span className="pointer-events-none absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap rounded-md bg-card border border-border text-foreground px-2 py-1 text-[10px] font-semibold shadow-lg opacity-0 group-hover/bookmark:opacity-100 transition-opacity z-50">
                {isBookmarked(row) ? "Remove bookmark" : "Bookmark sale"}
              </span>
            </button>
            <button
              type="button"
              className={`text-[12px] font-black text-foreground underline decoration-border underline-offset-4 ${
                canEdit ? "hover:decoration-muted-foreground cursor-pointer" : "cursor-default"
              }`}
              onClick={(event) => {
                event.preventDefault();
                if (canEdit) onEdit?.(row);
              }}
            >
              {row.name || "—"}
            </button>
          </div>
        ),
      },
      {
        key: "agent",
        label: "Assigned Agent",
        width: "150px",
        sortable: true,
        renderCell: (row) => (
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary border border-primary/20">
              <Bot className="h-3.5 w-3.5" />
            </span>
            <span className="text-[12px] font-semibold text-foreground truncate">
              {row.agent?.name || "Unassigned"}
            </span>
          </div>
        ),
      },
      {
        key: "objective",
        label: "Sales Objective",
        width: "200px",
        renderCell: (row) => (
          <span
            className="text-[12px] font-medium text-muted-foreground truncate block max-w-[240px]"
            title={row.objective || undefined}
          >
            {row.objective || "—"}
          </span>
        ),
      },
      {
        key: "callingHours",
        label: "Calling Hours",
        width: "140px",
        renderCell: (row) => (
          <span className="text-[12px] font-semibold text-muted-foreground">
            {row.callingHoursStart || "09:00"}–{row.callingHoursEnd || "18:00"} ({row.timezone || "UTC"})
          </span>
        ),
      },
      {
        key: "rules",
        label: "Concurrency",
        width: "110px",
        renderCell: (row) => (
          <span className="text-[12px] font-semibold text-muted-foreground">
            {row.concurrencyLimit || 1} lines (P{row.priority ?? 5})
          </span>
        ),
      },
      {
        key: "updatedAt",
        label: "Updated (UTC)",
        width: "140px",
        sortable: true,
        renderCell: (row) => (
          <span className="text-[12px] font-medium text-muted-foreground">
            {formatDate(row.updatedAt)}
          </span>
        ),
      },
    ],
    [canEdit, closeHoverSoon, handleBookmarkClick, handleMouseEnter, isBookmarked, onEdit],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        sortState={sortState}
        onSortChange={onSortChange}
        rowKey={rowKey}
        highlightRow={highlightRow}
        onHighlightComplete={onHighlightComplete}
        onRowClick={onEdit}
        rowActions={(row) => {
          const key = rowKey(row);
          const menuOpen = openRowMenu === key;
          return (
            <div className="sales-row-menu relative flex items-center justify-end px-2 z-20">
              <button
                type="button"
                data-sales-actions-trigger="true"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (menuOpen) {
                    setOpenRowMenu(null);
                    return;
                  }
                  const rect = event.currentTarget.getBoundingClientRect();
                  const menuWidth = 180;
                  const viewportWidth = typeof window !== "undefined" ? window.innerWidth : menuWidth + 16;
                  const left = Math.max(8, Math.min(rect.right - menuWidth, viewportWidth - menuWidth - 8));
                  const top = rect.bottom + 6;
                  setMenuPosition({ top, left });
                  setOpenRowMenu(key);
                }}
              >
                <EllipsisVertical size={16} />
              </button>
            </div>
          );
        }}
      />

      {/* Floating Kebab Actions Menu Portal */}
      {openRowMenu && menuPosition && activeRowForMenu && typeof document !== "undefined" &&
        createPortal(
          <div
            data-sales-actions-menu="true"
            className="fixed z-[9999] w-48 rounded-xl border border-border bg-card p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
            style={{ top: `${menuPosition.top}px`, left: `${menuPosition.left}px` }}
          >
            {canEdit && (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                onClick={() => {
                  setOpenRowMenu(null);
                  onEdit?.(activeRowForMenu);
                }}
              >
                <Pencil size={13} className="text-muted-foreground" />
                Edit campaign
              </button>
            )}

            {((activeRowForMenu.status === "RUNNING" && canPause) ||
              (activeRowForMenu.status !== "RUNNING" && canStart)) && (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                onClick={() => {
                  setOpenRowMenu(null);
                  onToggleStatus?.(activeRowForMenu);
                }}
              >
                {activeRowForMenu.status === "RUNNING" ? (
                  <>
                    <Pause size={13} className="text-amber-500" />
                    Pause dialing
                  </>
                ) : (
                  <>
                    <Play size={13} className="text-emerald-500" />
                    Start dialing
                  </>
                )}
              </button>
            )}

            {canClone && (
              <button
                type="button"
                disabled={cloneBusyId === activeRowForMenu.id}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-50 cursor-pointer"
                onClick={() => {
                  setOpenRowMenu(null);
                  onClone?.(activeRowForMenu);
                }}
              >
                <Copy size={13} className="text-muted-foreground" />
                {cloneBusyId === activeRowForMenu.id ? "Cloning…" : "Clone campaign"}
              </button>
            )}

            {canDelete && (
              <button
                type="button"
                disabled={deleteBusyId === activeRowForMenu.id}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-rose-500 hover:bg-rose-500/10 hover:text-rose-400 disabled:opacity-50 cursor-pointer"
                onClick={() => {
                  setOpenRowMenu(null);
                  onDelete?.(activeRowForMenu);
                }}
              >
                <Trash2 size={13} className="text-rose-500" />
                {deleteBusyId === activeRowForMenu.id ? "Archiving…" : "Archive campaign"}
              </button>
            )}
          </div>,
          document.body,
        )}

      {/* Hover Card Preview Portal */}
      {hoverCard && (
        <HoverCard
          open={Boolean(hoverCard)}
          anchorRect={hoverCard.rect}
          showClose={false}
          onClose={() => setHoverCard(null)}
          onMouseEnter={keepHoverOpen}
          onMouseLeave={closeHoverSoon}
          contentClassName="p-0 overflow-hidden"
          width={360}
          maxWidth={380}
        >
          {(() => {
            const row = hoverCard.row;
            const isRunning = row.status?.toLowerCase() === "running" || row.status?.toLowerCase() === "active";
            const isPaused = row.status?.toLowerCase() === "paused";
            const formattedDate = row.updatedAt || row.createdAt
              ? new Date(row.updatedAt || row.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase()
              : "RECENT";
            const formattedTime = row.updatedAt || row.createdAt
              ? new Date(row.updatedAt || row.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              : "";

            return (
              <div className="w-full p-5 text-foreground space-y-3.5 select-none overflow-hidden">
                {/* Top Pills Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-violet-600 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white shadow-xs">
                      Campaign
                    </span>
                    {isRunning ? (
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
                        Running
                      </span>
                    ) : isPaused ? (
                      <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 ring-1 ring-amber-500/30">
                        Paused
                      </span>
                    ) : (
                      <span className="rounded-full bg-zinc-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300 ring-1 ring-zinc-500/30">
                        {row.status}
                      </span>
                    )}
                  </div>

                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
                    {formattedDate}{formattedTime ? `, ${formattedTime}` : ""}
                  </span>
                </div>

                {/* Big Clean Headline */}
                <div>
                  <h3 className="text-[17px] font-semibold text-white/95 tracking-tight leading-snug">
                    {row.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-white/55 font-normal truncate">
                    {row.objective || "No objective set."}
                  </p>
                </div>

                {/* Key-Value Details */}
                <div className="space-y-2 border-t border-white/[0.06] pt-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">ID</span>
                    <button
                      type="button"
                      onClick={() => handleHoverCopy(row.id)}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-md hover:bg-violet-500/20 hover:border-violet-500/40 hover:text-white transition-all cursor-pointer"
                      title="Click to copy ID"
                    >
                      {hoverCopiedId === row.id ? "Copied!" : row.id.slice(0, 14) + "..."}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Assigned Agent</span>
                    <span className="text-[11px] text-white/80 font-medium">
                      {row.agent?.name || "Unassigned"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Calling Hours</span>
                    <span className="text-[11px] text-white/80 font-medium">
                      {row.callingHoursStart || "09:00"}–{row.callingHoursEnd || "18:00"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Voice Line</span>
                    <span className="text-[11px] text-emerald-400 font-medium">
                      Outbound · Verified
                    </span>
                  </div>
                </div>

                {/* Footer Action Button */}
                <div className="border-t border-white/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHoverCard(null);
                      if (onEdit) onEdit(row);
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold py-2.5 px-4 transition-colors cursor-pointer border-0 active:scale-[0.99]"
                  >
                    <span>Open full campaign details</span>
                    <ArrowRight size={13} className="text-white/60" />
                  </button>
                </div>
              </div>
            );
          })()}
        </HoverCard>
      )}
    </>
  );
});

export default SalesNewTable;
