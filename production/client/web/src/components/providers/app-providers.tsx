"use client";

import React, { useEffect } from "react";
import { Provider } from "react-redux";
import { store } from "@/store";
import { ToasterProvider, useToast } from "@/components/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceStateProvider } from "@/context/WorkspaceStateContext";
import { DataReadyProvider } from "@/context/DataReadyContext";

function DeploymentNotice() {
  const { toast } = useToast();

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_DEPLOYMENT_NOTICE === "true") {
      toast({
        title: "Production deployment ready",
        description: "Your new version is live. Review the dashboard for any issues.",
        variant: "default",
      });
    }
  }, [toast]);

  return null;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            refetchOnMount: false,
            staleTime: 60_000,
            gcTime: 10 * 60_000,
          },
        },
      }),
  );

  return (
    <Provider store={store}>
      <QueryClientProvider client={client}>
        <ToasterProvider>
          <WorkspaceStateProvider>
            <DataReadyProvider>
              <DeploymentNotice />
              {children}
            </DataReadyProvider>
          </WorkspaceStateProvider>
        </ToasterProvider>
      </QueryClientProvider>
    </Provider>
  );
}
