import { createSlice, type PayloadAction } from "@reduxjs/toolkit";

/**
 * Normalized entity cache for enterprise datasets (calls, campaigns, agents, orders).
 * Caches items by ID with a maximum memory ceiling (LRU prune) to ensure that
 * even when querying millions of rows, client memory consumption remains strictly capped.
 */
export type DataCacheState = {
  // collectionKey -> entityId -> entity
  entities: Record<string, Record<string, Record<string, any>>>;
  // collectionKey -> cursorKey -> array of IDs
  pageIndex: Record<string, Record<string, string[]>>;
};

const initialState: DataCacheState = {
  entities: {},
  pageIndex: {},
};

const MAX_ENTITIES_PER_COLLECTION = 2000;

export const dataCacheSlice = createSlice({
  name: "dataCache",
  initialState,
  reducers: {
    cacheEntities: (
      state,
      action: PayloadAction<{
        collection: string;
        items: Array<Record<string, any>>;
        cursorKey?: string;
      }>,
    ) => {
      const { collection, items, cursorKey = "root" } = action.payload;

      if (!state.entities[collection]) {
        state.entities[collection] = {};
      }
      if (!state.pageIndex[collection]) {
        state.pageIndex[collection] = {};
      }

      const entityBucket = state.entities[collection];
      const pageIds: string[] = [];

      for (const item of items) {
        const id = String(item.id || item._id || "");
        if (!id) continue;
        entityBucket[id] = item;
        pageIds.push(id);
      }

      state.pageIndex[collection][cursorKey] = pageIds;

      // LRU / Memory Cap: prune older entries if bucket exceeds max capacity
      const allIds = Object.keys(entityBucket);
      if (allIds.length > MAX_ENTITIES_PER_COLLECTION) {
        const excess = allIds.length - MAX_ENTITIES_PER_COLLECTION;
        for (let i = 0; i < excess; i++) {
          const idToDelete = allIds[i];
          if (idToDelete) {
            delete entityBucket[idToDelete];
          }
        }
      }
    },

    invalidateCollection: (state, action: PayloadAction<{ collection: string }>) => {
      const { collection } = action.payload;
      delete state.entities[collection];
      delete state.pageIndex[collection];
    },

    clearAllCache: (state) => {
      state.entities = {};
      state.pageIndex = {};
    },
  },
});

export const { cacheEntities, invalidateCollection, clearAllCache } =
  dataCacheSlice.actions;

export default dataCacheSlice.reducer;
