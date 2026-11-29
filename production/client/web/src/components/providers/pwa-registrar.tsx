"use client";

import { useEffect } from "react";

export default function PwaRegistrar() {
  useEffect(() => {
    const capacitor = (
      window as Window & {
        Capacitor?: {
          isNativePlatform?: () => boolean;
        };
      }
    ).Capacitor;
    const isNativeApp = capacitor?.isNativePlatform?.() === true;
    document.documentElement.classList.toggle("native-app", isNativeApp);

    if (isNativeApp) return;
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const register = () => navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);
  return null;
}
