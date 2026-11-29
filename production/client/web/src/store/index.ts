import { configureStore } from "@reduxjs/toolkit";
import tableReducer from "./slices/tableSlice";
import dataCacheReducer from "./slices/dataCacheSlice";

export const store = configureStore({
  reducer: {
    table: tableReducer,
    dataCache: dataCacheReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: false, // Optimized for high-throughput enterprise records
    }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;
