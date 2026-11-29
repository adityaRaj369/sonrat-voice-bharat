"use client";

import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, RefreshCw, Settings } from "lucide-react";
import { useToast } from "@/components/ui";
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";
import { friendlyApiError } from "@/services/api/http";
import { whatsappApi } from "@/services/api/whatsapp";
import WhatsAppTemplateWorkspace from "./components/WhatsAppTemplateWorkspace";

export default function WhatsAppTemplatesPage() {
  const client = useQueryClient();
  const { toast } = useToast();

  const notify = (
    title: string,
    variant: "success" | "destructive" = "success",
  ) => toast({ title, variant });

  const connection = useQuery({
    queryKey: ["whatsapp", "connection"],
    queryFn: whatsappApi.connection,
    retry: false,
  });

  const connected = connection.data?.connection;
  const templates = useQuery({
    queryKey: ["whatsapp", "templates"],
    queryFn: whatsappApi.templates,
    retry: false,
    enabled: Boolean(connected),
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const createTemplate = useMutation({
    mutationFn: whatsappApi.createTemplate,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["whatsapp", "templates"] });
      notify("Template request saved as a local draft");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const syncTemplates = useMutation({
    mutationFn: whatsappApi.syncTemplates,
    onSuccess: (result) => {
      client.setQueryData(["whatsapp", "templates"], result);
      notify(
        `${result.items.length} Meta template${result.items.length === 1 ? "" : "s"} synchronized`,
      );
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  return (
    <div className="h-full min-h-0 overflow-y-auto overscroll-contain bg-background px-4 py-6 text-foreground sm:px-8">
      <main className="mx-auto w-full max-w-7xl space-y-6 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-5">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
              <WhatsAppIcon size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">
                  WhatsApp Templates
                </h1>
                {connected && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-400">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                    Meta Active
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Preview, prepare, synchronize, and manage organization
                templates.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/whatsapp"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3.5 py-2 text-xs font-semibold hover:bg-accent"
            >
              <Settings size={14} />
              Settings
            </Link>
            <Link
              href="/whatsapp/inbox"
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-primary/20"
            >
              <MessageSquare size={14} />
              Customer Inbox
            </Link>
            <button
              type="button"
              onClick={() => syncTemplates.mutate()}
              disabled={!connected || syncTemplates.isPending}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3.5 py-2 text-xs font-semibold hover:bg-accent"
            >
              <RefreshCw
                size={13}
                className={
                  syncTemplates.isPending ? "animate-spin text-primary" : ""
                }
              />
              {syncTemplates.isPending ? "Syncing Meta…" : "Sync Meta"}
            </button>
          </div>
        </div>

        {!connected && !connection.isLoading && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            Connect this organization&apos;s Meta WhatsApp account in{" "}
            <Link
              href="/whatsapp"
              className="font-semibold underline underline-offset-2"
            >
              Settings
            </Link>{" "}
            before synchronizing templates.
          </div>
        )}

        <WhatsAppTemplateWorkspace
          connected={Boolean(connected)}
          templates={templates.data?.items ?? []}
          loading={templates.isLoading}
          syncing={syncTemplates.isPending}
          saving={createTemplate.isPending}
          onSync={() => syncTemplates.mutate()}
          onCreate={(request) => createTemplate.mutateAsync(request)}
        />
      </main>
    </div>
  );
}
