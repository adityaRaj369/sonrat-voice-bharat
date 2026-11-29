"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  Bot,
  Copy,
  EllipsisVertical,
  Phone,
  PhoneCall,
  Clock,
  TrendingUp,
  FileText,
  Volume2,
  ExternalLink,
  ArrowRight,
} from "lucide-react";
import DataTable, { type DataTableColumn } from "@/components/common/DataTable";
import HoverCard from "@/components/common/HoverCard";
import StatusPill from "@/components/ui/StatusPill";
import { formatDate, formatDuration } from "@/lib/utils";
import type { Call } from "@/lib/types";
import type { OutboundCallSortState } from "../hooks/useOutboundCallsData";

const rowKey = (row: Call) => row?.id;

export type OutboundCallsTableProps = {
  rows?: Call[];
  loading?: boolean;
  bookmarks?: any[];
  onToggleBookmark?: (row: Call) => void;
  onSelectCall?: (row: Call) => void;
  highlightRow?: string | null;
  onHighlightComplete?: () => void;
  sortState?: OutboundCallSortState;
  onSortChange?: (next: OutboundCallSortState) => void;
};

const OutboundCallsTable = memo(function OutboundCallsTable({
  rows = [],
  loading = false,
  bookmarks = [],
  onToggleBookmark,
  onSelectCall,
  highlightRow,
  onHighlightComplete,
  sortState,
  onSortChange,
}: OutboundCallsTableProps) {
  const [openRowMenu, setOpenRowMenu] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);
  const [hoverCard, setHoverCard] = useState<{
    row: Call;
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
    (event: React.MouseEvent<HTMLDivElement>, row: Call) => {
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
    (row: Call) => {
      return (bookmarks || []).some(
        (b) =>
          b?.id === row.id ||
          b?._id === row.id ||
          b?.key === row.contact?.name ||
          b?.key === row.toNumber,
      );
    },
    [bookmarks],
  );

  const handleBookmarkClick = useCallback(
    (event: React.MouseEvent, row: Call) => {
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
        target?.closest?.('[data-call-actions-menu="true"]') ||
        target?.closest?.('[data-call-actions-trigger="true"]')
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

  const columns: DataTableColumn<Call>[] = useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        width: "120px",
        sticky: true,
        stickyLeft: "0px",
        renderCell: (row) => {
          const isCompleted = row.status === "COMPLETED";
          const isActive = row.status === "AI_ACTIVE" || row.status === "IN_PROGRESS";
          const isRinging = row.status === "RINGING";
          const label = isCompleted
            ? "Completed"
            : isActive
              ? "Active"
              : isRinging
                ? "Ringing"
                : row.status === "NO_ANSWER"
                  ? "No Ans"
                  : row.status === "BUSY"
                    ? "Busy"
                    : row.status === "FAILED"
                      ? "Failed"
                      : "Queued";

          return (
            <StatusPill
              value={isCompleted || isActive}
              trueLabel={isActive ? "Active" : "Completed"}
              falseLabel={label}
            />
          );
        },
      },
      {
        key: "contact",
        label: "Contact",
        mobilePrimary: true,
        width: "180px",
        sortable: true,
        sticky: true,
        stickyLeft: "120px",
        renderCell: (row) => {
          const contactName =
            row.contact?.name || row.toNumber || "Unknown Lead";

          return (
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
                  {isBookmarked(row) ? "Remove bookmark" : "Bookmark call"}
                </span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  onSelectCall?.(row);
                }}
                className="text-[12px] font-bold text-foreground underline decoration-border underline-offset-4 hover:decoration-muted-foreground text-left cursor-pointer truncate"
              >
                {contactName}
              </button>
            </div>
          );
        },
      },
      {
        key: "phoneNumber",
        label: "Phone Number",
        width: "130px",
        sortable: true,
        renderCell: (row) => {
          const phone =
            row.toNumber ||
            row.contact?.normalizedPhone ||
            row.contact?.rawPhone ||
            "—";
          return (
            <div className="flex items-center gap-1.5 font-mono text-[12px] font-semibold text-muted-foreground truncate">
              <Phone size={12} className="text-muted-foreground shrink-0" />
              <span className="truncate">{phone}</span>
            </div>
          );
        },
      },
      {
        key: "agent",
        label: "Assigned Agent",
        width: "140px",
        sortable: true,
        renderCell: (row) => (
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary border border-primary/20">
              <Bot className="h-3.5 w-3.5" />
            </span>
            <span className="text-[12px] font-semibold text-foreground truncate">
              {row.agent?.name || "Ava (Default)"}
            </span>
          </div>
        ),
      },
      {
        key: "campaign",
        label: "Sale Campaign",
        width: "160px",
        renderCell: (row) => (
          <div className="flex items-center gap-1.5 text-[12px] font-semibold text-muted-foreground truncate">
            <TrendingUp size={13} className="text-muted-foreground shrink-0" />
            <span className="truncate">{row.campaign?.name || "Direct Dial"}</span>
          </div>
        ),
      },
      {
        key: "outcome",
        label: "Outcome",
        width: "120px",
        renderCell: (row) => {
          const outcome = row.outcomeDetail?.outcome || row.outcome;
          if (!outcome) {
            return <span className="text-[12px] font-medium text-muted-foreground">—</span>;
          }

          const isPositive =
            outcome.includes("INTERESTED") ||
            outcome.includes("QUALIFIED") ||
            outcome.includes("MEETING");
          const isFollowup = outcome.includes("CALLBACK");
          const isNegative =
            outcome.includes("NOT_INTERESTED") || outcome.includes("DNC");

          const badgeClasses = isPositive
            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
            : isFollowup
              ? "border-sky-500/30 bg-sky-500/10 text-sky-400"
              : isNegative
                ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
                : "border-border bg-muted/60 text-muted-foreground";

          return (
            <span
              className={`inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold leading-tight uppercase tracking-wider ${badgeClasses}`}
            >
              {outcome.replace(/_/g, " ")}
            </span>
          );
        },
      },
      {
        key: "duration",
        label: "Duration",
        width: "80px",
        sortable: true,
        renderCell: (row) => (
          <span className="text-[12px] font-semibold text-muted-foreground">
            {formatDuration(row.durationSeconds)}
          </span>
        ),
      },
      {
        key: "startedAt",
        label: "Started (UTC)",
        width: "140px",
        sortable: true,
        renderCell: (row) => (
          <span className="text-[12px] font-medium text-muted-foreground">
            {formatDate(row.startedAt || row.createdAt)}
          </span>
        ),
      },
    ],
    [closeHoverSoon, handleBookmarkClick, handleMouseEnter, isBookmarked, onSelectCall],
  );

  return (
    <>
      <DataTable
        columns={columns}
        data={rows}
        loading={loading}
        emptyState={
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 shadow-2xs mb-3">
              <PhoneCall size={22} />
            </div>
            <h3 className="text-sm font-bold text-foreground">No outbound calls found</h3>
            <p className="mt-1 text-xs text-muted-foreground max-w-sm">
              Outbound calls are logged here as campaigns dial prospects or direct calls are placed.
            </p>
          </div>
        }
        sortState={sortState}
        onSortChange={onSortChange}
        rowKey={rowKey}
        highlightRow={highlightRow}
        onHighlightComplete={onHighlightComplete}
        onRowClick={(row) => onSelectCall?.(row)}
        rowActions={(row) => {
          const key = rowKey(row);
          const menuOpen = openRowMenu === key;
          return (
            <div className="call-row-menu relative flex items-center justify-end px-2 z-20">
              <button
                type="button"
                data-call-actions-trigger="true"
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
            data-call-actions-menu="true"
            className="fixed z-[9999] w-48 rounded-xl border border-border bg-card p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
            style={{ top: `${menuPosition.top}px`, left: `${menuPosition.left}px` }}
          >
            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
              onClick={() => {
                setOpenRowMenu(null);
                onSelectCall?.(activeRowForMenu);
              }}
            >
              <FileText size={13} className="text-muted-foreground" />
              View Call Details
            </button>

            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
              onClick={() => {
                setOpenRowMenu(null);
                navigator.clipboard.writeText(activeRowForMenu.id);
              }}
            >
              <Copy size={13} className="text-muted-foreground" />
              Copy Call ID
            </button>

            {activeRowForMenu.toNumber && (
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                onClick={() => {
                  setOpenRowMenu(null);
                  navigator.clipboard.writeText(activeRowForMenu.toNumber!);
                }}
              >
                <Phone size={13} className="text-muted-foreground" />
                Copy Phone Number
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
            const isCompleted = row.status?.toLowerCase() === "completed";
            const isConnected = Boolean(row.startedAt || (row.durationSeconds && row.durationSeconds > 0));
            const formattedDate = row.createdAt
              ? new Date(row.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase()
              : "RECENT";
            const formattedTime = row.createdAt
              ? new Date(row.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              : "";

            const contactName = row.contact?.name || row.toNumber || "Unknown Contact";
            const contactPhone = row.contact?.normalizedPhone || row.contact?.rawPhone || row.toNumber || "";
            const outcomeText = row.outcome || row.outcomeDetail?.outcome || (row.status ? row.status.toUpperCase() : "CONNECTED");

            return (
              <div className="w-full p-5 text-foreground space-y-3.5 select-none overflow-hidden">
                {/* Top Pills Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-violet-600 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white shadow-xs">
                      Voice Call
                    </span>
                    {isConnected ? (
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
                        Connected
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
                    {contactName}
                  </h3>
                  <p className="mt-0.5 text-xs text-white/55 font-normal truncate">
                    {contactPhone}
                  </p>
                </div>

                {/* Key-Value Details */}
                <div className="space-y-2 border-t border-white/[0.06] pt-3 text-xs">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Call ID</span>
                    <button
                      type="button"
                      onClick={() => handleHoverCopy(row.id)}
                      className="inline-flex items-center gap-1.5 font-mono text-[11px] text-violet-300 bg-violet-500/10 border border-violet-500/20 px-2 py-0.5 rounded-md hover:bg-violet-500/20 hover:border-violet-500/40 hover:text-white transition-all cursor-pointer"
                      title="Click to copy Call ID"
                    >
                      {hoverCopiedId === row.id ? "Copied!" : row.id.slice(0, 14) + "..."}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Outcome</span>
                    <span className="text-[11px] text-white/80 font-medium">
                      {outcomeText}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Assigned Agent</span>
                    <span className="text-[11px] text-white/80 font-medium">
                      {row.agent?.name || "Ava (Default)"}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="text-white/40 text-[11px] shrink-0">Call Duration</span>
                    <span className="text-[11px] text-emerald-400 font-medium">
                      {formatDuration(row.durationSeconds)} · Verified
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
                      if (onSelectCall) onSelectCall(row);
                    }}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold py-2.5 px-4 transition-colors cursor-pointer border-0 active:scale-[0.99]"
                  >
                    <span>Open full call details</span>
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

export default OutboundCallsTable;
