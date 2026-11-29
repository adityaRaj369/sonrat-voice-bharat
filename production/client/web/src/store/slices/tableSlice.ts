import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

export type TableSortState = {
  key: string;
  direction: "asc" | "desc";
} | null;

export type TableState = {
  tableId: string;
  page: number;
  pageSize: number;
  cursor: string | null;
  cursorHistory: (string | null)[];
  hasMore: boolean;
  filters: Record<string, string | number | boolean | undefined>;
  sort: TableSortState;
  selectedIds: string[];
  totalCount: number | null;
};

export type TableSliceState = {
  tables: Record<string, TableState>;
};

const defaultTableState = (tableId: string, pageSize = 25): TableState => ({
  tableId,
  page: 0,
  pageSize,
  cursor: null,
  cursorHistory: [null],
  hasMore: false,
  filters: {},
  sort: null,
  selectedIds: [],
  totalCount: null,
});

const initialState: TableSliceState = {
  tables: {},
};

export const tableSlice = createSlice({
  name: "table",
  initialState,
  reducers: {
    initTable: (
      state,
      action: PayloadAction<{ tableId: string; pageSize?: number }>,
    ) => {
      const { tableId, pageSize = 25 } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId, pageSize);
      }
    },

    setTableFilter: (
      state,
      action: PayloadAction<{
        tableId: string;
        key: string;
        value: string | number | boolean | undefined;
      }>,
    ) => {
      const { tableId, key, value } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      state.tables[tableId].filters[key] = value;
      // Reset pagination when filter changes
      state.tables[tableId].page = 0;
      state.tables[tableId].cursor = null;
      state.tables[tableId].cursorHistory = [null];
    },

    setTableFilters: (
      state,
      action: PayloadAction<{
        tableId: string;
        filters: Record<string, string | number | boolean | undefined>;
      }>,
    ) => {
      const { tableId, filters } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      state.tables[tableId].filters = { ...state.tables[tableId].filters, ...filters };
      state.tables[tableId].page = 0;
      state.tables[tableId].cursor = null;
      state.tables[tableId].cursorHistory = [null];
    },

    setTableSort: (
      state,
      action: PayloadAction<{ tableId: string; sort: TableSortState }>,
    ) => {
      const { tableId, sort } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      state.tables[tableId].sort = sort;
      state.tables[tableId].page = 0;
      state.tables[tableId].cursor = null;
      state.tables[tableId].cursorHistory = [null];
    },

    setTablePage: (
      state,
      action: PayloadAction<{ tableId: string; page: number }>,
    ) => {
      const { tableId, page } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      state.tables[tableId].page = page;
    },

    setTablePageSize: (
      state,
      action: PayloadAction<{ tableId: string; pageSize: number }>,
    ) => {
      const { tableId, pageSize } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId, pageSize);
      }
      state.tables[tableId].pageSize = pageSize;
      state.tables[tableId].page = 0;
      state.tables[tableId].cursor = null;
      state.tables[tableId].cursorHistory = [null];
    },

    stepCursorForward: (
      state,
      action: PayloadAction<{ tableId: string; nextCursor: string | null; hasMore: boolean }>,
    ) => {
      const { tableId, nextCursor, hasMore } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      const t = state.tables[tableId];
      t.page += 1;
      t.cursor = nextCursor;
      t.cursorHistory.push(nextCursor);
      t.hasMore = hasMore;
    },

    stepCursorBackward: (state, action: PayloadAction<{ tableId: string }>) => {
      const { tableId } = action.payload;
      const t = state.tables[tableId];
      if (!t || t.page <= 0) return;
      t.page -= 1;
      t.cursorHistory.pop();
      t.cursor = t.cursorHistory[t.cursorHistory.length - 1] ?? null;
      t.hasMore = true;
    },

    setTableCursorData: (
      state,
      action: PayloadAction<{
        tableId: string;
        nextCursor: string | null;
        hasMore: boolean;
        totalCount?: number | null;
      }>,
    ) => {
      const { tableId, nextCursor, hasMore, totalCount } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      const t = state.tables[tableId];
      t.hasMore = hasMore;
      if (totalCount !== undefined) t.totalCount = totalCount;
    },

    toggleRowSelection: (
      state,
      action: PayloadAction<{ tableId: string; rowId: string }>,
    ) => {
      const { tableId, rowId } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      const selected = state.tables[tableId].selectedIds;
      const idx = selected.indexOf(rowId);
      if (idx === -1) {
        selected.push(rowId);
      } else {
        selected.splice(idx, 1);
      }
    },

    setAllRowSelection: (
      state,
      action: PayloadAction<{ tableId: string; rowIds: string[] }>,
    ) => {
      const { tableId, rowIds } = action.payload;
      if (!state.tables[tableId]) {
        state.tables[tableId] = defaultTableState(tableId);
      }
      state.tables[tableId].selectedIds = rowIds;
    },

    clearRowSelection: (state, action: PayloadAction<{ tableId: string }>) => {
      const { tableId } = action.payload;
      if (state.tables[tableId]) {
        state.tables[tableId].selectedIds = [];
      }
    },

    resetTable: (state, action: PayloadAction<{ tableId: string }>) => {
      const { tableId } = action.payload;
      const existingPageSize = state.tables[tableId]?.pageSize ?? 25;
      state.tables[tableId] = defaultTableState(tableId, existingPageSize);
    },
  },
});

export const {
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
} = tableSlice.actions;

export default tableSlice.reducer;
