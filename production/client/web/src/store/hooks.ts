import { type TypedUseSelectorHook, useDispatch, useSelector } from "react-redux";
import { useCallback, useEffect, useMemo } from "react";
import type { RootState, AppDispatch } from "./index";
import {
  initTable,
  setTableFilter,
  setTableFilters,
  setTableSort,
  setTablePage,
  setTablePageSize,
  stepCursorForward,
  stepCursorBackward,
  setTableCursorData,
  toggleRowSelection,
  setAllRowSelection,
  clearRowSelection,
  resetTable,
  type TableSortState,
} from "./slices/tableSlice";

export const useAppDispatch = () => useDispatch<AppDispatch>();
export const useAppSelector: TypedUseSelectorHook<RootState> = useSelector;

/**
 * Enterprise hook to drive any table with Redux-backed state,
 * cursor-based windowing, and safe handling of millions of records.
 */
export function useEnterpriseTable(tableId: string, defaultPageSize = 25) {
  const dispatch = useAppDispatch();
  const tableState = useAppSelector((state) => state.table.tables[tableId]);

  useEffect(() => {
    dispatch(initTable({ tableId, pageSize: defaultPageSize }));
  }, [dispatch, tableId, defaultPageSize]);

  const page = tableState?.page ?? 0;
  const pageSize = tableState?.pageSize ?? defaultPageSize;
  const cursor = tableState?.cursor ?? null;
  const hasMore = tableState?.hasMore ?? false;
  const filters = useMemo(() => tableState?.filters ?? {}, [tableState?.filters]);
  const sort = tableState?.sort ?? null;
  const selectedIds = useMemo(() => tableState?.selectedIds ?? [], [tableState?.selectedIds]);
  const totalCount = tableState?.totalCount ?? null;
  const canGoPrevious = page > 0;

  const setFilter = useCallback(
    (key: string, value: string | number | boolean | undefined) => {
      dispatch(setTableFilter({ tableId, key, value }));
    },
    [dispatch, tableId],
  );

  const setMultipleFilters = useCallback(
    (newFilters: Record<string, string | number | boolean | undefined>) => {
      dispatch(setTableFilters({ tableId, filters: newFilters }));
    },
    [dispatch, tableId],
  );

  const setSort = useCallback(
    (newSort: TableSortState) => {
      dispatch(setTableSort({ tableId, sort: newSort }));
    },
    [dispatch, tableId],
  );

  const setPage = useCallback(
    (newPage: number) => {
      dispatch(setTablePage({ tableId, page: newPage }));
    },
    [dispatch, tableId],
  );

  const setPageSize = useCallback(
    (newPageSize: number) => {
      dispatch(setTablePageSize({ tableId, pageSize: newPageSize }));
    },
    [dispatch, tableId],
  );

  const nextCursorPage = useCallback(
    (nextCursor: string | null, nextHasMore: boolean) => {
      dispatch(stepCursorForward({ tableId, nextCursor, hasMore: nextHasMore }));
    },
    [dispatch, tableId],
  );

  const prevCursorPage = useCallback(() => {
    dispatch(stepCursorBackward({ tableId }));
  }, [dispatch, tableId]);

  const setCursorData = useCallback(
    (nextCursor: string | null, nextHasMore: boolean, total?: number | null) => {
      dispatch(setTableCursorData({ tableId, nextCursor, hasMore: nextHasMore, totalCount: total }));
    },
    [dispatch, tableId],
  );

  const toggleSelect = useCallback(
    (rowId: string) => {
      dispatch(toggleRowSelection({ tableId, rowId }));
    },
    [dispatch, tableId],
  );

  const selectAll = useCallback(
    (rowIds: string[]) => {
      dispatch(setAllRowSelection({ tableId, rowIds }));
    },
    [dispatch, tableId],
  );

  const clearSelection = useCallback(() => {
    dispatch(clearRowSelection({ tableId }));
  }, [dispatch, tableId]);

  const reset = useCallback(() => {
    dispatch(resetTable({ tableId }));
  }, [dispatch, tableId]);

  return {
    page,
    pageSize,
    cursor,
    hasMore,
    canGoPrevious,
    filters,
    sort,
    selectedIds,
    totalCount,
    setFilter,
    setMultipleFilters,
    setSort,
    setPage,
    setPageSize,
    nextCursorPage,
    prevCursorPage,
    setCursorData,
    toggleSelect,
    selectAll,
    clearSelection,
    reset,
  };
}
