"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/hooks/use-auth";
import { useWorkspaceState } from "@/hooks/workspace/useWorkspaceState";
import { useDataReady } from "@/context/DataReadyContext";
import { ApiError } from "@/services/api/http";
import { SonratWorkspaceShell } from "@/components/shell/sonrat-workspace-shell";
import { SplashScreen } from "@/components/common/splash-screen";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const { data, isLoading, error, isFetching, isError, refetch } = useAuth();
  const workspace = useWorkspaceState();
  const { isPageReady } = useDataReady();
  const router = useRouter();
  const pathname = usePathname();

  // 1. Minimum luxury splash presentation duration (1400ms) for brand motion
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [splashRemoved, setSplashRemoved] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setMinSplashElapsed(true);
    }, 1400);
    return () => clearTimeout(timer);
  }, []);

  // 2. Safety timeout fallback (4200ms) prevents infinite splash if third-party call stalls
  const [safetyTimeoutElapsed, setSafetyTimeoutElapsed] = useState(false);
  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setSafetyTimeoutElapsed(true);
    }, 4200);
    return () => clearTimeout(safetyTimer);
  }, []);

  const isUnauthorized =
    (error instanceof ApiError && (error.status === 401 || error.status === 403)) ||
    (!isLoading && !isFetching && !isError && !data?.user);

  useEffect(() => {
    if (isLoading || isFetching) return;
    if (isUnauthorized) {
      router.replace(`/login?next=${encodeURIComponent(pathname || "/dashboard")}`);
    }
  }, [isUnauthorized, isFetching, isLoading, pathname, router]);

  // 3. Complete Data Readiness Criteria:
  // - User session authenticated
  // - Workspace state hydrated (pins, recents, context ready)
  // - Current view's live data loaded (or safety timeout elapsed)
  const isAuthReady = Boolean(data?.user) && !isLoading && !isFetching;
  const isDataFullyLoaded =
    isAuthReady &&
    (workspace.hydrated || safetyTimeoutElapsed) &&
    (isPageReady || safetyTimeoutElapsed);

  const canFadeOut = minSplashElapsed && isDataFullyLoaded;

  useEffect(() => {
    if (!canFadeOut) return;
    setIsFadingOut(true);
    const timer = setTimeout(() => {
      setSplashRemoved(true);
    }, 500);
    return () => clearTimeout(timer);
  }, [canFadeOut]);

  // Handle transient server/database connection error without kicking the user out
  if (isError && !isUnauthorized) {
    return (
      <SplashScreen
        isReconnecting={true}
        onRetry={() => void refetch()}
        onSignOut={() =>
          router.replace(`/login?next=${encodeURIComponent(pathname || "/dashboard")}`)
        }
      />
    );
  }

  // Not yet authorized or initial redirect in flight
  if (isUnauthorized) {
    return <SplashScreen />;
  }

  return (
    <>
      {!splashRemoved && <SplashScreen fadeOut={isFadingOut} />}
      {data?.user ? <SonratWorkspaceShell>{children}</SonratWorkspaceShell> : null}
    </>
  );
}
