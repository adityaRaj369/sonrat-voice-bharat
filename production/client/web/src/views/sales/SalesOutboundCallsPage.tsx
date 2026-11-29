"use client";

/**
 * Sales outbound call history — Calls API filtered to OUTBOUND.
 * Rebuilt using the exact SEAM DataTable management architecture as Sales and Agents:
 * - Dedicated filter bar with StatusFilterDropdown and Agent filter
 * - Showing 1-X of Y count
 * - DataTable with HoverCard preview, Kebab actions menu portal, and bookmarks
 * - Full bottom Pagination component
 * - Rich 4-tab slide-over details drawer
 */
import React, { useCallback, useEffect, useState } from "react";
import { useWorkspaceState } from "@/hooks/workspace/useWorkspaceState";
import { useAuth } from "@/hooks/use-auth";
import { useDataReady } from "@/context/DataReadyContext";
import { useToast } from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import WorkspacePanel from "@/components/common/workspacepanel/WorkspacePanel";
import PermissionGate from "@/components/security/PermissionGate";
import { formatDate } from "@/lib/utils";
import type { Call } from "@/lib/types";

import { useOutboundCallsData } from "./hooks/useOutboundCallsData";
import OutboundCallsFilter from "./components/OutboundCallsFilter";
import { FilterToolbarSummary } from "@/components/common/FilterToolbar";
import OutboundCallsTable from "./components/OutboundCallsTable";
import OutboundCallDetailDrawer from "./components/OutboundCallDetailDrawer";

const mapCallBookmarks = (bookmarks: any[] = []) =>
  bookmarks
    .filter((b) => b?.serviceKey === "calls" || b?.serviceKey === "sales")
    .map((b) => {
      const payload = b?.payload && typeof b.payload === "object" ? b.payload : {};
      return {
        ...payload,
        id: (payload as any)?.id || b?.id || b?._id,
        _bookmarkId: b?.id || b?._id,
        bookmarkedAt: b?.savedAt,
      };
    });

export default function SalesOutboundCallsPage() {
  const workspace = useWorkspaceState();
  const { can } = useAuth();
  const { markPageReady } = useDataReady();
  const { toast } = useToast();

  const notify = useCallback(
    (type: "success" | "error" | "info", msg: string) => {
      toast({
        title: msg,
        variant: type === "error" ? "destructive" : type === "success" ? "success" : "default",
      });
    },
    [toast],
  );

  const {
    querySearch,
    setQuerySearch,
    queryStatus,
    setQueryStatus,
    queryAgentId,
    setQueryAgentId,
    page,
    setPage,
    pageSize,
    setPageSize,
    rows,
    total,
    loading,
    error,
    isFetching,
    totalPages,
    supportsLastPage,
    startIdx,
    endIdx,
    applyFilter,
    resetFilter,
    refresh,
    highlightRow,
    setHighlightRow,
    sortState,
    handleSortChange,
  } = useOutboundCallsData(20, notify);

  const [bookmarkedRows, setBookmarkedRows] = useState(() =>
    mapCallBookmarks(Array.isArray(workspace?.bookmarks) ? workspace.bookmarks : []),
  );

  useEffect(() => {
    setBookmarkedRows(
      mapCallBookmarks(Array.isArray(workspace?.bookmarks) ? workspace.bookmarks : []),
    );
  }, [workspace?.bookmarks]);

  useEffect(() => {
    if (!loading) {
      markPageReady();
    }
  }, [loading, markPageReady]);

  const [selectedCall, setSelectedCall] = useState<Call | null>(null);

  const handleToggleBookmark = useCallback(
    async (row: Call) => {
      const existing = bookmarkedRows.find(
        (b) => b.id === row.id || b._bookmarkId === row.id,
      );

      if (existing) {
        const idToRemove = existing._bookmarkId || existing.id || row.id;
        setBookmarkedRows((prev) =>
          prev.filter((item) => item.id !== row.id && item._bookmarkId !== idToRemove),
        );
        try {
          await workspace.removeBookmark?.(idToRemove);
          notify("info", "Bookmark removed");
        } catch {
          setBookmarkedRows((prev) => [existing, ...prev]);
        }
        return;
      }

      const optimisticBookmark = {
        id: row.id,
        key: row.contact?.name || row.toNumber || row.id,
        name: row.contact?.name || row.toNumber || "Call",
        _bookmarkId: row.id,
        bookmarkedAt: new Date().toISOString(),
      };

      setBookmarkedRows((prev) => [optimisticBookmark, ...prev]);

      try {
        await workspace.addBookmark?.({
          serviceKey: "calls",
          route: "/sales/calls",
          label: row.contact?.name || row.toNumber || "Outbound Call",
          payload: {
            id: row.id,
            status: row.status,
            contactName: row.contact?.name,
            phoneNumber: row.toNumber,
          },
        });
        notify("success", "Bookmark saved");
      } catch {
        setBookmarkedRows((prev) =>
          prev.filter((item) => item.id !== row.id),
        );
      }
    },
    [bookmarkedRows, notify, workspace],
  );

  return (
    <PermissionGate permission="campaigns.show_menu">
      <div className="flex h-full flex-col overflow-hidden bg-card text-foreground">
        {/* Top Header Filter Strip */}
        <div className="border-b border-border px-6 py-2">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <div className="flex items-center gap-2 flex-wrap flex-1">
              <OutboundCallsFilter
                querySearch={querySearch}
                setQuerySearch={setQuerySearch}
                queryStatus={queryStatus}
                setQueryStatus={setQueryStatus}
                queryAgentId={queryAgentId}
                setQueryAgentId={setQueryAgentId}
                onSubmit={applyFilter}
                onReset={resetFilter}
                onRefresh={refresh}
                isFetching={isFetching}
              />
            </div>
          </div>

          <div className="pb-1 pt-1 text-[12px] font-medium text-muted-foreground">
            {!loading && (
              <span>
                Showing <b>{startIdx}</b>–<b>{endIdx}</b> of <b>{total}</b>
              </span>
            )}
          </div>
        </div>

        {/* Data Table & Pagination Section */}
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
          {error ? (
            <div className="m-4 flex items-center justify-between rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              <span>Outbound calls could not be loaded: {error}</span>
              <button type="button" className="font-semibold underline" onClick={refresh}>Retry</button>
            </div>
          ) : null}
          <div className="flex-1 min-h-0 overflow-hidden">
            <OutboundCallsTable
              rows={rows}
              loading={loading}
              bookmarks={bookmarkedRows}
              onToggleBookmark={handleToggleBookmark}
              onSelectCall={(call) => setSelectedCall(call)}
              highlightRow={highlightRow}
              onHighlightComplete={() => setHighlightRow(null)}
              sortState={sortState}
              onSortChange={handleSortChange}
            />
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            pageSize={pageSize}
            onFirst={() => setPage(0)}
            onPrev={() => setPage((prev) => Math.max(0, prev - 1))}
            onNext={() => setPage((prev) => Math.min(totalPages - 1, prev + 1))}
            onLast={() => setPage(totalPages - 1)}
            supportsLast={supportsLastPage}
            onPageSizeChange={(value) => {
              setPageSize(value);
              setPage(0);
            }}
          />
        </div>

        {/* Slide-over details drawer on row click */}
        <WorkspacePanel
          isOpen={Boolean(selectedCall)}
          onClose={() => setSelectedCall(null)}
          title={
            selectedCall
              ? selectedCall.contact?.name || selectedCall.toNumber || "Outbound Call"
              : "Outbound Call Details"
          }
          subtitle="Outbound Calls"
          description={
            selectedCall?.startedAt
              ? `Dialed on ${formatDate(selectedCall.startedAt)} · VoiceLink Telephony`
              : "Inspect call intelligence, live audio playback, conversation transcript, and telephony logs"
          }
          widthClass="w-full max-w-[1200px] sm:w-[90vw]"
        >
          <OutboundCallDetailDrawer
            callId={selectedCall?.id || null}
            initialCall={selectedCall}
            onClose={() => setSelectedCall(null)}
          />
        </WorkspacePanel>
      </div>
    </PermissionGate>
  );
}
