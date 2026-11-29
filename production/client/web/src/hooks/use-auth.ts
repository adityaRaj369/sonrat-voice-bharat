"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import {
  canPermission,
} from "@sonrat/shared";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/http";
import type { AuthMeResponse } from "@/lib/types";

export const authKeys = {
  me: ["auth", "me"] as const,
};

const AUTH_SYNC_KEY = "sonrat:auth-sync";

function broadcastAuthChange() {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(AUTH_SYNC_KEY, String(Date.now()));
}

function resolvePermissions(data?: {
  permissions?: string[];
} | null): string[] {
  if (data?.permissions?.length) return data.permissions;
  return [];
}

export function useAuth() {
  const query = useQuery<AuthMeResponse | null>({
    queryKey: authKeys.me,
    queryFn: () => authApi.me(),
    retry: (failureCount, error) => {
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        return false;
      }
      return failureCount < 1;
    },
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });
  const { refetch } = query;

  useEffect(() => {
    const syncAuthState = (event: StorageEvent) => {
      if (event.key !== AUTH_SYNC_KEY) return;
      void refetch();
    };

    window.addEventListener("storage", syncAuthState);
    return () => window.removeEventListener("storage", syncAuthState);
  }, [refetch]);

  const permissions = useMemo(
    () => resolvePermissions(query.data),
    [query.data],
  );

  const can = useCallback(
    (permission: string) => {
      if (!permission) return true;
      if (query.data?.platformRole === "SUPER_ADMIN") return true;
      return canPermission(permissions, permission);
    },
    [permissions, query.data?.platformRole],
  );

  return {
    ...query,
    data: query.data ?? null,
    permissions,
    can,
  };
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.login,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: authKeys.me });
      broadcastAuthChange();
    },
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.register,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: authKeys.me });
      broadcastAuthChange();
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    onSuccess: () => {
      qc.setQueryData<AuthMeResponse | null>(authKeys.me, null);
      qc.clear();
      broadcastAuthChange();
    },
  });
}

export function useSwitchOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (organizationId: string) =>
      authApi.switchOrganization(organizationId),
    onSuccess: () => qc.invalidateQueries(),
  });
}
