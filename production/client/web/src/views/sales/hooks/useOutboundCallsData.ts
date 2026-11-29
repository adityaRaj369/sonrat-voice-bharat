"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCalls, callKeys } from "@/hooks/use-calls";
import { useAppDispatch } from "@/store/hooks";
import { cacheEntities } from "@/store/slices/dataCacheSlice";
import type { Call } from "@/lib/types";

export type OutboundCallSortState = {
  key: string;
  direction: "asc" | "desc";
} | null;

export function useOutboundCallsData(
  defaultPageSize = 20,
  notify?: (type: "success" | "error" | "info", msg: string) => void,
) {
  const queryClient = useQueryClient();
  const dispatch = useAppDispatch();

  const [querySearch, setQuerySearch] = useState("");
  const [queryStatus, setQueryStatus] = useState("");
  const [queryAgentId, setQueryAgentId] = useState("");

  const [appliedFilters, setAppliedFilters] = useState({
    search: "",
    status: "",
    agentId: "",
  });

  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(defaultPageSize);
  const [pageCursors, setPageCursors] = useState<Array<string | undefined>>([
    undefined,
  ]);
  const [sortState, setSortState] = useState<OutboundCallSortState>({
    key: "startedAt",
    direction: "desc",
  });
  const [highlightRow, setHighlightRow] = useState<string | null>(null);

  // Fetch outbound calls with server-side filters and cursor support for million-scale datasets
  const { data, error, isLoading, isFetching, refetch } = useCalls({
    direction: "OUTBOUND",
    search: appliedFilters.search.trim() || undefined,
    status: appliedFilters.status || undefined,
    agentId: appliedFilters.agentId || undefined,
    cursor: pageCursors[page],
    limit: pageSize,
  });

  const allRows: Call[] = useMemo(() => data?.items ?? [], [data?.items]);

  useEffect(() => {
    if (!data?.hasMore || !data.nextCursor) return;
    setPageCursors((current) => {
      if (current[page + 1] === data.nextCursor) return current;
      const next = current.slice(0, page + 1);
      next[page + 1] = data.nextCursor ?? undefined;
      return next;
    });
  }, [data?.hasMore, data?.nextCursor, page]);

  // Sync to Redux normalized entity cache (memory-capped LRU)
  useEffect(() => {
    if (allRows.length > 0) {
      dispatch(cacheEntities({ collection: "calls", items: allRows }));
    }
  }, [allRows, dispatch]);

  const filteredRows = useMemo(() => {
    let result = allRows;

    // Sort
    if (sortState) {
      const { key, direction } = sortState;
      result = [...result].sort((a, b) => {
        let aVal: any = a[key as keyof Call];
        let bVal: any = b[key as keyof Call];

        if (key === "contact") {
          aVal = a.contact?.name || a.toNumber || "";
          bVal = b.contact?.name || b.toNumber || "";
        } else if (key === "phoneNumber") {
          aVal = a.toNumber || a.contact?.normalizedPhone || a.contact?.rawPhone || "";
          bVal = b.toNumber || b.contact?.normalizedPhone || b.contact?.rawPhone || "";
        } else if (key === "agent") {
          aVal = a.agent?.name || "";
          bVal = b.agent?.name || "";
        } else if (key === "duration") {
          aVal = a.durationSeconds || 0;
          bVal = b.durationSeconds || 0;
        } else if (key === "startedAt") {
          aVal = new Date(a.startedAt || a.createdAt).getTime();
          bVal = new Date(b.startedAt || b.createdAt).getTime();
        }

        if (aVal == null) return direction === "asc" ? 1 : -1;
        if (bVal == null) return direction === "asc" ? -1 : 1;

        if (typeof aVal === "string") {
          return direction === "asc" ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
        }
        return direction === "asc" ? (aVal > bVal ? 1 : -1) : aVal < bVal ? 1 : -1;
      });
    }

    return result;
  }, [allRows, sortState]);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages - 1);
  const startIdx = total === 0 ? 0 : currentPage * pageSize + 1;
  const endIdx = Math.min(total, (currentPage + 1) * pageSize);

  const paginatedRows = filteredRows;

  const applyFilter = useCallback(() => {
    setAppliedFilters({
      search: querySearch.trim(),
      status: queryStatus,
      agentId: queryAgentId,
    });
    setPage(0);
    setPageCursors([undefined]);
  }, [querySearch, queryStatus, queryAgentId]);

  const resetFilter = useCallback(() => {
    setQuerySearch("");
    setQueryStatus("");
    setQueryAgentId("");
    setAppliedFilters({
      search: "",
      status: "",
      agentId: "",
    });
    setPage(0);
    setPageCursors([undefined]);
  }, []);

  const handleSortChange = useCallback((next: OutboundCallSortState) => {
    setSortState(next);
  }, []);

  const refresh = useCallback(() => {
    void refetch();
    notify?.("info", "Refreshed outbound call logs");
  }, [refetch, notify]);

  return {
    querySearch,
    setQuerySearch,
    queryStatus,
    setQueryStatus,
    queryAgentId,
    setQueryAgentId,
    page: currentPage,
    setPage,
    pageSize,
    setPageSize,
    supportsLastPage: false,
    rows: paginatedRows,
    total,
    loading: isLoading,
    error: error instanceof Error ? error.message : error ? "Failed to load outbound calls" : null,
    isFetching,
    totalPages,
    startIdx,
    endIdx,
    applyFilter,
    resetFilter,
    refresh,
    highlightRow,
    setHighlightRow,
    sortState,
    handleSortChange,
  };
}
