"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname } from "next/navigation";

interface DataReadyContextValue {
  isPageReady: boolean;
  markPageReady: () => void;
  resetPageReady: () => void;
}

const DataReadyContext = createContext<DataReadyContextValue>({
  isPageReady: false,
  markPageReady: () => {},
  resetPageReady: () => {},
});

export function DataReadyProvider({ children }: { children: React.ReactNode }) {
  const [isPageReady, setIsPageReady] = useState(false);
  const pathname = usePathname();

  // Reset readiness state whenever route changes
  useEffect(() => {
    setIsPageReady(false);
  }, [pathname]);

  const markPageReady = useCallback(() => {
    setIsPageReady(true);
  }, []);

  const resetPageReady = useCallback(() => {
    setIsPageReady(false);
  }, []);

  const value = useMemo(
    () => ({ isPageReady, markPageReady, resetPageReady }),
    [isPageReady, markPageReady, resetPageReady],
  );

  return (
    <DataReadyContext.Provider value={value}>
      {children}
    </DataReadyContext.Provider>
  );
}

export function useDataReady() {
  return useContext(DataReadyContext);
}
