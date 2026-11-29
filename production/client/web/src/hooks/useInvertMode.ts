"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

const STORAGE_KEY = "sonrat_invert_mode";
const CLASS_NAME = "seam-invert-mode";
const EVENT_NAME = "sonrat-invert-mode-change";

let cachedState: boolean | null = null;
const listeners = new Set<() => void>();

function readStorage(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getSnapshot(): boolean {
  if (cachedState === null) cachedState = readStorage();
  return cachedState;
}

function getServerSnapshot(): boolean {
  return false;
}

function applyClass(enabled: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle(CLASS_NAME, enabled);
  document.documentElement.classList.toggle("dark", enabled);
}

function setStoreValue(next: boolean) {
  if (cachedState === next) return;
  cachedState = next;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: next }));
    }
  } catch {
    // Theme persistence is best effort.
  }
  applyClass(next);
  listeners.forEach((listener) => listener());
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  const onCustomEvent = (event: Event) => {
    const next = Boolean((event as CustomEvent<boolean>).detail);
    if (cachedState !== next) {
      cachedState = next;
      applyClass(next);
      callback();
    }
  };
  const onStorageEvent = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      const next = event.newValue === "1";
      if (cachedState !== next) {
        cachedState = next;
        applyClass(next);
        callback();
      }
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener(EVENT_NAME, onCustomEvent);
    window.addEventListener("storage", onStorageEvent);
  }
  return () => {
    listeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener(EVENT_NAME, onCustomEvent);
      window.removeEventListener("storage", onStorageEvent);
    }
  };
}

export function useInvertMode() {
  const enabled = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => applyClass(enabled), [enabled]);

  const setEnabled = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    const current = getSnapshot();
    setStoreValue(typeof value === "function" ? value(current) : value);
  }, []);

  return [enabled, setEnabled] as const;
}
