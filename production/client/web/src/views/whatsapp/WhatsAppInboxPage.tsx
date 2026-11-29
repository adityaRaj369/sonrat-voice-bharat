"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  Clock,
  Clock3,
  Copy,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  MessageCircle,
  MessageSquare,
  Phone,
  PhoneCall,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  User,
  Users,
  X,
  Zap,
} from "lucide-react";
import {
  whatsappApi,
  type WhatsAppConversation,
  type WhatsAppTemplate,
} from "@/services/api/whatsapp";
import { friendlyApiError } from "@/services/api/http";
import { CustomSelect, useToast } from "@/components/ui";
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";
import WorkspacePanel from "@/components/common/workspacepanel/WorkspacePanel";

// Format timestamps for display
function formatTime(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const now = new Date();
  const isToday =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();

  if (isToday) {
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === date.getFullYear() &&
    yesterday.getMonth() === date.getMonth() &&
    yesterday.getDate() === date.getDate();

  if (isYesterday) {
    return "Yesterday";
  }

  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatFullDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

// Clean phone formatting (+91 95995 99936, +1 (555) 649-0661, etc.)
function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "—";
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 12 && cleaned.startsWith("91")) {
    return `+91 ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  if (cleaned.length === 11 && cleaned.startsWith("1")) {
    return `+1 (${cleaned.slice(1, 4)}) ${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
  }
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  return phone.startsWith("+") ? phone : `+${phone}`;
}

// Check 24-hour Meta customer-initiated window
function getWindowStatus(windowExpiresAt?: string | null): {
  isOpen: boolean;
  label: string;
  subtext: string;
} {
  if (!windowExpiresAt) {
    return {
      isOpen: false,
      label: "Window Expired",
      subtext: "Free-form replies disabled · Approved template required",
    };
  }
  const expiry = new Date(windowExpiresAt).getTime();
  const diffMs = expiry - Date.now();
  if (diffMs <= 0) {
    return {
      isOpen: false,
      label: "Window Expired",
      subtext: "Free-form replies disabled · Approved template required",
    };
  }
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return {
    isOpen: true,
    label: "24h Window Active",
    subtext: `${hours}h ${mins}m left for free-form replies`,
  };
}

function isCallMessage(metadata: unknown) {
  return Boolean(
    metadata &&
    typeof metadata === "object" &&
    !Array.isArray(metadata) &&
    "callId" in metadata,
  );
}

function getMessageImageUrl(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
    return null;
  const meta = metadata as Record<string, unknown>;
  if (typeof meta.imageUrl === "string" && meta.imageUrl) return meta.imageUrl;
  if (typeof meta.mediaUrl === "string" && meta.mediaUrl) return meta.mediaUrl;
  if (typeof meta.url === "string" && meta.url) return meta.url;
  return null;
}

// Supports Meta positional (`{{1}}`) and named (`{{customer_name}}`) parameters.
function parseTemplateVariables(body?: string): string[] {
  if (!body) return [];
  const named = Array.from(
    body.matchAll(/\{\{([a-z][a-z0-9_]*)\}\}/gi),
    (match) => match[1]!.toLowerCase(),
  );
  if (named.length) return Array.from(new Set(named));
  let highestPosition = 0;
  for (const match of body.matchAll(/\{\{(\d+)\}\}/g)) {
    highestPosition = Math.max(highestPosition, Number(match[1]));
  }
  return Array.from({ length: highestPosition }, (_, index) =>
    String(index + 1),
  );
}

function renderTemplatePreview(
  body: string,
  variables: Record<string, string>,
): string {
  let result = body;
  for (const name of parseTemplateVariables(body)) {
    const value = isCustomerNameVariable(name)
      ? variables[name] || variables.customer_name || "Customer"
      : variables[name];
    result = result.replaceAll(`{{${name}}}`, value || `{{${name}}}`);
  }
  return result;
}

function isCustomerNameVariable(name: string): boolean {
  return [
    "customer_name",
    "customer",
    "contact_name",
    "user_name",
    "name",
  ].includes(name);
}

// High-end Avatar: NEVER display a raw digit "9" from country code!
function ContactAvatar({
  name,
  phone,
  size = "md",
}: {
  name?: string | null;
  phone: string;
  size?: "sm" | "md" | "lg";
}) {
  const isActualName =
    Boolean(name) &&
    name!.trim().length > 0 &&
    name!.toLowerCase() !== "customer" &&
    !/^\+?\d+$/.test(name!.trim());

  const sizeClasses = {
    sm: "h-8 w-8 text-xs",
    md: "h-9 w-9 text-xs",
    lg: "h-11 w-11 text-sm font-semibold",
  }[size];

  if (isActualName) {
    const trimmed = name!.trim();
    const parts = trimmed.split(/\s+/).filter(Boolean);
    const first = parts[0] || "";
    const second = parts[1] || "";
    const initials =
      parts.length > 1 && first && second
        ? `${first[0]}${second[0]}`.toUpperCase()
        : first.slice(0, 2).toUpperCase() || "WA";

    return (
      <div
        className={`${sizeClasses} shrink-0 grid place-items-center rounded-full bg-gradient-to-br from-violet-500/25 to-primary/20 text-primary border border-primary/30 font-semibold shadow-inner`}
      >
        {initials}
      </div>
    );
  }

  // Fallback for numeric phone or unknown contact: Sleek User icon with emerald glass backing
  return (
    <div
      className={`${sizeClasses} shrink-0 grid place-items-center rounded-full bg-gradient-to-br from-emerald-500/20 via-teal-500/15 to-primary/10 text-emerald-400 border border-emerald-500/30 shadow-inner`}
    >
      <User
        className={
          size === "lg"
            ? "h-5 w-5 text-emerald-400"
            : size === "sm"
              ? "h-3.5 w-3.5 text-emerald-400"
              : "h-4 w-4 text-emerald-400"
        }
      />
    </div>
  );
}

// Template Message bubble inside conversation
function TemplateMessageBubble({ name }: { name: string }) {
  return (
    <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/30 px-3.5 py-2.5 my-1 backdrop-blur-xs">
      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-emerald-400">
        <FileText size={12} />
        <span>Meta Approved Template</span>
      </div>
      <p className="mt-1 text-xs font-medium text-emerald-100 break-all">
        {name}
      </p>
    </div>
  );
}

type OptimisticMessage = {
  id: string;
  direction: string;
  type: string;
  body: string | null;
  templateName: string | null;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  orderId: string | null;
  ticketId: string | null;
  metadata: unknown;
  isNew?: boolean;
};

export default function WhatsAppInboxPage() {
  const client = useQueryClient();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"OPEN" | "ALL" | "CLOSED">("OPEN");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [previewTime, setPreviewTime] = useState(() => new Date());
  const [composer, setComposer] = useState("");
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [attachedImage, setAttachedImage] = useState<{
    file?: File;
    previewUrl: string;
    name?: string;
  } | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    caption?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Optimistic local messages state (keyed by phone)
  const [localMessages, setLocalMessages] = useState<
    Record<string, OptimisticMessage[]>
  >({});

  // Track read timestamps for conversations to hide unread icons when seen
  const [lastSeenMap, setLastSeenMap] = useState<Record<string, number>>({});

  useEffect(() => {
    try {
      const stored = localStorage.getItem("sonrat_whatsapp_last_seen");
      if (stored) {
        setLastSeenMap(JSON.parse(stored));
      }
    } catch {}
  }, []);

  const markConversationAsRead = useCallback((convId: string) => {
    setLastSeenMap((prev) => {
      const now = Date.now();
      const updated = { ...prev, [convId]: now };
      try {
        localStorage.setItem(
          "sonrat_whatsapp_last_seen",
          JSON.stringify(updated),
        );
      } catch {}
      return updated;
    });
  }, []);

  // Drawers state (using standard Sonrat WorkspacePanel)
  const [showBulk, setShowBulk] = useState(false);
  const [showQuickTemplate, setShowQuickTemplate] = useState(false);

  // Bulk Template Drawer state
  const [bulkPhones, setBulkPhones] = useState("");
  const [bulkTemplate, setBulkTemplate] = useState("");
  const [bulkVariablesMap, setBulkVariablesMap] = useState<
    Record<string, string>
  >({});

  // Single Customer Quick Template Drawer state
  const [quickTemplateName, setQuickTemplateName] = useState("");
  const [quickVariablesMap, setQuickVariablesMap] = useState<
    Record<string, string>
  >({});

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const connection = useQuery({
    queryKey: ["whatsapp", "connection"],
    queryFn: whatsappApi.connection,
    retry: false,
  });

  const templates = useQuery({
    queryKey: ["whatsapp", "templates"],
    queryFn: whatsappApi.templates,
    enabled: Boolean(connection.data?.connection),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const conversations = useQuery({
    queryKey: ["whatsapp", "inbox", search, status],
    queryFn: () =>
      whatsappApi.conversations({
        search: search.trim() || undefined,
        status: status === "ALL" ? undefined : status,
        limit: 100,
      }),
    enabled: Boolean(connection.data?.connection),
    refetchInterval: connection.data?.connection ? 5000 : false,
    staleTime: 0,
  });

  const items = useMemo(
    () => conversations.data?.items ?? [],
    [conversations.data?.items],
  );

  const selectedConversationId = selectedId ?? items[0]?.id ?? null;

  const selectedSummary = useMemo(
    () =>
      items.find((item) => item.id === selectedConversationId) ??
      items[0] ??
      null,
    [items, selectedConversationId],
  );

  // The inbox response is optimized for the conversation list. Always load the
  // selected conversation from its detail endpoint so the chat stream includes
  // newly queued templates and the complete message history.
  const conversationDetail = useQuery({
    queryKey: ["whatsapp", "conversation", selectedConversationId],
    queryFn: () => whatsappApi.conversation(selectedConversationId!),
    enabled: Boolean(connection.data?.connection && selectedConversationId),
    refetchInterval:
      connection.data?.connection && selectedConversationId ? 5000 : false,
    staleTime: 0,
  });

  const selected = useMemo(() => {
    const detailed = conversationDetail.data?.conversation;
    return detailed?.id === selectedConversationId
      ? { ...selectedSummary, ...detailed, calls: selectedSummary?.calls }
      : selectedSummary;
  }, [
    conversationDetail.data?.conversation,
    selectedConversationId,
    selectedSummary,
  ]);

  // Mark currently active/viewed conversation as read
  useEffect(() => {
    if (selected?.id) {
      markConversationAsRead(selected.id);
    }
  }, [selected?.id, markConversationAsRead]);

  const approvedTemplates = useMemo(
    () =>
      (templates.data?.items ?? []).filter(
        (item) => item.status === "APPROVED",
      ),
    [templates.data?.items],
  );

  const activeConnection = connection.data?.connection;

  // Combine server messages with local optimistic messages for instant millisecond delivery
  const displayMessages = useMemo(() => {
    if (!selected) return [];
    const serverMsgs = selected.messages || [];
    const optimistic = localMessages[selected.customerPhone] || [];

    // Filter optimistic messages that server has already synced
    const unconfirmed = optimistic.filter(
      (opt) =>
        !serverMsgs.some(
          (srv) =>
            srv.direction === "OUTBOUND" &&
            srv.body === opt.body &&
            Math.abs(
              new Date(srv.createdAt).getTime() -
                new Date(opt.createdAt).getTime(),
            ) < 30000,
        ),
    );
    return [...serverMsgs, ...unconfirmed];
  }, [selected, localMessages]);

  // Smooth scroll to bottom like WhatsApp
  const scrollToBottom = useCallback((smooth = true) => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({
        behavior: smooth ? "smooth" : "auto",
        block: "end",
      });
    } else if (chatScrollRef.current) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: smooth ? "smooth" : "auto",
      });
    }
  }, []);

  // Auto-scroll on conversation change or new message arrival
  useEffect(() => {
    scrollToBottom(true);
  }, [displayMessages.length, selected?.id, scrollToBottom]);

  // Listen to global shell header "+ BULK TEMPLATE" action button
  useEffect(() => {
    const handleOpenBulk = () => setShowBulk(true);
    window.addEventListener("sonrat-open-bulk-template", handleOpenBulk);
    return () =>
      window.removeEventListener("sonrat-open-bulk-template", handleOpenBulk);
  }, []);

  useEffect(() => {
    const updateTime = () => setPreviewTime(new Date());
    updateTime();
    const timer = window.setInterval(updateTime, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const refreshConversationQueries = useCallback(() => {
    void client.invalidateQueries({ queryKey: ["whatsapp", "inbox"] });
    if (selectedConversationId) {
      void client.invalidateQueries({
        queryKey: ["whatsapp", "conversation", selectedConversationId],
      });
    }
  }, [client, selectedConversationId]);

  const notify = (
    title: string,
    variant: "success" | "destructive" = "success",
  ) => toast({ title, variant });

  // Send free-form text message mutation
  const send = useMutation({
    mutationFn: (bodyText: string) =>
      whatsappApi.send({
        phone: selected?.customerPhone ?? "",
        body: bodyText,
        type: "text",
        metadata: { source: "whatsapp_inbox" },
      }),
    onSuccess: () => {
      refreshConversationQueries();
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const handlePaste = (e: React.ClipboardEvent) => {
    const clipboardItems = e.clipboardData?.items;
    if (!clipboardItems) return;
    for (let i = 0; i < clipboardItems.length; i++) {
      const item = clipboardItems[i];
      if (!item) continue;
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          const previewUrl = URL.createObjectURL(file);
          setAttachedImage({
            file,
            previewUrl,
            name: file.name || "pasted-photo.png",
          });
          e.preventDefault();
          break;
        }
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const previewUrl = URL.createObjectURL(file);
      setAttachedImage({ file, previewUrl, name: file.name });
      e.target.value = "";
    }
  };

  // Millisecond-instant optimistic message handler (supporting text and image)
  const handleSendMessage = async () => {
    const text = composer.trim();
    const imageToSend = attachedImage;
    if ((!text && !imageToSend) || !selected) return;

    const phone = selected.customerPhone;
    const tempId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();
    const isImage = Boolean(imageToSend);

    const optimisticMsg: OptimisticMessage = {
      id: tempId,
      direction: "OUTBOUND",
      type: isImage ? "image" : "text",
      body: text || null,
      templateName: null,
      status: "SENT",
      errorCode: null,
      errorMessage: null,
      createdAt: nowIso,
      sentAt: nowIso,
      deliveredAt: null,
      readAt: null,
      orderId: null,
      ticketId: null,
      metadata: {
        source: "whatsapp_inbox",
        ...(isImage && imageToSend ? { imageUrl: imageToSend.previewUrl } : {}),
      },
      isNew: true,
    };

    // 1. Immediately wipe composer and attached image in 0ms
    setComposer("");
    setAttachedImage(null);

    // 2. Immediately append to chat state
    setLocalMessages((prev) => ({
      ...prev,
      [phone]: [...(prev[phone] || []), optimisticMsg],
    }));

    // 3. Immediately trigger smooth scroll down
    requestAnimationFrame(() => {
      scrollToBottom(true);
    });

    // 4. Background network dispatch
    if (isImage && imageToSend) {
      try {
        let finalImageUrl = imageToSend.previewUrl;
        if (imageToSend.file) {
          const uploadRes = await whatsappApi.uploadMedia(imageToSend.file);
          finalImageUrl = uploadRes.url;
        }
        await whatsappApi.send({
          phone,
          body: text || undefined,
          type: "image",
          metadata: { imageUrl: finalImageUrl, source: "whatsapp_inbox" },
        });
        refreshConversationQueries();
      } catch (err) {
        setLocalMessages((prev) => ({
          ...prev,
          [phone]: (prev[phone] || []).map((m) =>
            m.id === tempId
              ? { ...m, status: "FAILED", errorMessage: friendlyApiError(err) }
              : m,
          ),
        }));
        notify(friendlyApiError(err), "destructive");
      }
    } else {
      send.mutate(text, {
        onError: (err) => {
          setLocalMessages((prev) => ({
            ...prev,
            [phone]: (prev[phone] || []).map((m) =>
              m.id === tempId
                ? {
                    ...m,
                    status: "FAILED",
                    errorMessage: friendlyApiError(err),
                  }
                : m,
            ),
          }));
        },
        onSuccess: () => {
          refreshConversationQueries();
        },
      });
    }
  };

  // Selected quick template details & parsed variables
  const selectedQuickTemplate = approvedTemplates.find(
    (t) => t.name === quickTemplateName,
  );
  const quickVariableIndices = useMemo(
    () => parseTemplateVariables(selectedQuickTemplate?.body),
    [selectedQuickTemplate?.body],
  );
  const quickPreviewVariables = useMemo(() => {
    const values = { ...quickVariablesMap };
    for (const name of quickVariableIndices) {
      if (isCustomerNameVariable(name)) {
        values[name] = selected?.contact?.name || "Customer";
      }
    }
    return values;
  }, [quickVariableIndices, quickVariablesMap, selected?.contact?.name]);

  // Selected bulk template details & parsed variables
  const selectedBulkTemplate = approvedTemplates.find(
    (t) => t.name === bulkTemplate,
  );
  const bulkVariableIndices = useMemo(
    () => parseTemplateVariables(selectedBulkTemplate?.body),
    [selectedBulkTemplate?.body],
  );
  const bulkPreviewVariables = useMemo(() => {
    const values = { ...bulkVariablesMap };
    for (const name of bulkVariableIndices) {
      if (isCustomerNameVariable(name)) {
        values[name] = "Customer";
      }
    }
    return values;
  }, [bulkVariableIndices, bulkVariablesMap]);

  // Send single customer template message
  const sendQuickTemplateMutation = useMutation({
    mutationFn: () => {
      const vars = quickVariableIndices.map((idx) =>
        isCustomerNameVariable(idx)
          ? "{{customer_name}}"
          : quickVariablesMap[idx] || "",
      );
      return whatsappApi.send({
        phone: selected?.customerPhone ?? "",
        type: "template",
        templateName: quickTemplateName,
        metadata: {
          source: "whatsapp_inbox_quick_template",
          templateVariables: vars,
        },
      });
    },
    onSuccess: () => {
      setShowQuickTemplate(false);
      setQuickTemplateName("");
      setQuickVariablesMap({});
      refreshConversationQueries();
      notify("Template message queued for delivery");
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  // Bulk template queue
  const bulk = useMutation({
    mutationFn: () => {
      const vars = bulkVariableIndices.map((idx) =>
        isCustomerNameVariable(idx)
          ? "{{customer_name}}"
          : bulkVariablesMap[idx] || "",
      );
      return whatsappApi.bulk({
        phones: bulkPhones
          .split(/[\n,;]+/)
          .map((value) => value.trim())
          .filter(Boolean),
        templateName: bulkTemplate,
        templateVariables: vars,
        metadata: { source: "whatsapp_inbox_bulk" },
      });
    },
    onSuccess: (result) => {
      setShowBulk(false);
      setBulkPhones("");
      setBulkTemplate("");
      setBulkVariablesMap({});
      notify(
        `${result.queued} message${result.queued === 1 ? "" : "s"} queued`,
      );
      refreshConversationQueries();
    },
    onError: (error) => notify(friendlyApiError(error), "destructive"),
  });

  const handleCopyPhone = useCallback((phone: string) => {
    void navigator.clipboard.writeText(phone);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 2000);
  }, []);

  // Compute status counts
  const counts = useMemo(() => {
    let openCount = 0;
    let closedCount = 0;
    for (const item of items) {
      if (item.status === "CLOSED") closedCount++;
      else openCount++;
    }
    return {
      open: openCount,
      closed: closedCount,
      all: items.length,
    };
  }, [items]);

  // Compute latest message preview for conversation row (includes optimistic message)
  const getLatestRowMessage = (item: WhatsAppConversation) => {
    const serverLast = item.messages?.[item.messages.length - 1];
    const local = localMessages[item.customerPhone];
    const localLast = local?.[local.length - 1];
    if (!serverLast && !localLast) return null;
    if (!serverLast) return localLast;
    if (!localLast) return serverLast;
    return new Date(localLast.createdAt).getTime() >
      new Date(serverLast.createdAt).getTime()
      ? localLast
      : serverLast;
  };

  if (!activeConnection) {
    return (
      <div className="flex h-full min-h-0 flex-col items-center justify-center p-8 bg-background text-foreground">
        <div className="w-full max-w-md rounded-2xl border border-border/80 bg-card/60 p-8 text-center backdrop-blur-md shadow-xl">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-4">
            <WhatsAppIcon size={28} />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            WhatsApp Not Connected
          </h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Connect an official Meta WhatsApp Cloud API number in Settings to
            unlock customer messaging, automated notifications, and AI support.
          </p>
          <Link
            href="/whatsapp"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition"
          >
            <span>Configure WhatsApp Connection</span>
            <ExternalLink size={14} />
          </Link>
        </div>
      </div>
    );
  }

  const windowStatus = getWindowStatus(selected?.windowExpiresAt);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground select-none overflow-hidden">
      {/* WhatsApp Spring Animation Style */}
      <style>{`
        @keyframes waBubbleSlideUp {
          0% {
            opacity: 0;
            transform: translateY(16px) scale(0.97);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        .animate-wa-bubble {
          animation: waBubbleSlideUp 0.18s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      {/* 3-Column Inbox Workspace - Flows directly to top */}
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-[minmax(0,1fr)] divide-x divide-border/60 md:grid-cols-[20rem_minmax(0,1fr)] lg:grid-cols-[20rem_minmax(0,1fr)_18rem]">
        {/* Left Column: Conversations List */}
        <aside className={`${selectedId ? "hidden md:flex" : "flex"} min-h-0 min-w-0 flex-col bg-card/30`}>
          {/* Search & Status Filters */}
          <div className="space-y-2.5 border-b border-border/60 p-3 bg-card/20">
            <div className="relative">
              <Search
                className="absolute left-3 top-2.5 text-muted-foreground"
                size={14}
              />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full rounded-xl border border-border/70 bg-background/80 pl-9 pr-8 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
                placeholder="Search chats, phone, name..."
                aria-label="Search conversations"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Filter Tabs */}
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-background/60 p-1 text-[11px] font-semibold border border-border/50">
              <button
                type="button"
                onClick={() => setStatus("OPEN")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition cursor-pointer ${
                  status === "OPEN"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                }`}
              >
                <span>Open</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9.5px] ${
                    status === "OPEN"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {counts.open}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatus("ALL")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition cursor-pointer ${
                  status === "ALL"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                }`}
              >
                <span>All</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9.5px] ${
                    status === "ALL"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {counts.all}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setStatus("CLOSED")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition cursor-pointer ${
                  status === "CLOSED"
                    ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-white/[0.04]"
                }`}
              >
                <span>Closed</span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[9.5px] ${
                    status === "CLOSED"
                      ? "bg-primary-foreground/20 text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {counts.closed}
                </span>
              </button>
            </div>
          </div>

          {/* Conversations Scrollable List */}
          <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border/40">
            {conversations.isLoading && (
              <div className="p-8 text-center text-xs text-muted-foreground">
                <RefreshCw
                  className="mx-auto mb-2 animate-spin text-primary"
                  size={18}
                />
                <span>Loading WhatsApp conversations…</span>
              </div>
            )}

            {!conversations.isLoading && items.length === 0 && (
              <div className="p-8 text-center text-xs text-muted-foreground">
                <MessageSquare className="mx-auto mb-2 opacity-40" size={24} />
                <p className="font-semibold text-foreground/80">
                  No conversations
                </p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Inbound customer texts and voice-order updates will appear
                  here.
                </p>
              </div>
            )}

            {items.map((item) => {
              const last = getLatestRowMessage(item);
              const isSelected = selected?.id === item.id;
              const displayName =
                item.contact?.name &&
                item.contact.name.toLowerCase() !== "customer"
                  ? item.contact.name
                  : formatPhone(item.customerPhone);

              // Calculate unread inbound messages (never unread if selected or closed)
              const lastSeen = lastSeenMap[item.id] || 0;
              const unreadInbound =
                !isSelected && item.status !== "CLOSED"
                  ? (item.messages ?? []).filter(
                      (m) =>
                        m.direction === "INBOUND" &&
                        new Date(m.createdAt).getTime() > lastSeen,
                    )
                  : [];
              const hasUnread = unreadInbound.length > 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(item.id);
                    markConversationAsRead(item.id);
                  }}
                  className={`w-full px-4 py-3 text-left transition cursor-pointer ${
                    isSelected
                      ? "bg-primary/10 border-l-2 border-l-primary shadow-xs"
                      : "hover:bg-white/[0.03]"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <ContactAvatar
                      name={item.contact?.name}
                      phone={item.customerPhone}
                      size="md"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p
                          className={`truncate text-xs font-semibold ${
                            isSelected ? "text-primary" : "text-foreground"
                          }`}
                        >
                          {displayName}
                        </p>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {last ? formatTime(last.createdAt) : ""}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] text-muted-foreground">
                          {last?.type === "image" ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              <ImageIcon size={11} />
                              <span>{last.body || "Photo"}</span>
                            </span>
                          ) : last?.body ? (
                            last.body
                          ) : last?.templateName ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <FileText size={10} />
                              <span>Template · {last.templateName}</span>
                            </span>
                          ) : (
                            <span className="italic opacity-60">
                              No messages yet
                            </span>
                          )}
                        </p>

                        {item.status === "CLOSED" ? (
                          <span className="rounded-full bg-muted px-1.5 py-0.2 text-[9px] font-semibold text-muted-foreground uppercase">
                            Closed
                          </span>
                        ) : hasUnread ? (
                          unreadInbound.length > 1 ? (
                            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-white shrink-0">
                              {unreadInbound.length}
                            </span>
                          ) : (
                            <span
                              className="h-2 w-2 rounded-full bg-emerald-400 shrink-0 ring-2 ring-emerald-400/20 shadow-xs"
                              title="Unread message"
                            />
                          )
                        ) : null}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Center Column: Active Conversation Canvas */}
        <main className={`${selectedId ? "flex" : "hidden md:flex"} min-h-0 min-w-0 flex-1 flex-col bg-background/50`}>
          {selected ? (
            <>
              {/* Conversation Top Header */}
              <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-card/40 px-3 py-2.5 backdrop-blur-md sm:px-5 sm:py-3">
                <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground md:hidden"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft size={20} />
                  </button>
                  <ContactAvatar
                    name={selected.contact?.name}
                    phone={selected.customerPhone}
                    size="md"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="truncate text-sm font-bold text-foreground">
                        {selected.contact?.name &&
                        selected.contact.name.toLowerCase() !== "customer"
                          ? selected.contact.name
                          : "WhatsApp Customer"}
                      </h2>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          selected.status === "CLOSED"
                            ? "bg-muted text-muted-foreground"
                            : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            selected.status === "CLOSED"
                              ? "bg-muted-foreground"
                              : "bg-emerald-400"
                          }`}
                        />
                        {selected.status}
                      </span>
                    </div>

                    <p className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                      <span>{formatPhone(selected.customerPhone)}</span>
                      <span>•</span>
                      <span
                        className={
                          windowStatus.isOpen
                            ? "text-emerald-400"
                            : "text-amber-400"
                        }
                      >
                        {windowStatus.label}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQuickTemplate(true)}
                    className="inline-flex h-11 w-11 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 text-xs font-semibold text-primary hover:bg-primary/20 transition cursor-pointer sm:h-auto sm:w-auto sm:px-3 sm:py-1.5"
                  >
                    <Zap size={13} />
                    <span className="hidden sm:inline">Send Template</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void conversations.refetch();
                      if (selectedConversationId) {
                        void conversationDetail.refetch();
                      }
                    }}
                    className="grid h-11 w-11 place-items-center rounded-xl border border-border/70 bg-card text-muted-foreground hover:text-foreground transition cursor-pointer sm:h-8 sm:w-8 sm:rounded-lg"
                    title="Refresh chat"
                  >
                    <RefreshCw
                      size={13}
                      className={
                        conversations.isFetching ||
                        conversationDetail.isFetching
                          ? "animate-spin text-primary"
                          : ""
                      }
                    />
                  </button>
                </div>
              </div>

              {/* Messages Body */}
              <div
                ref={chatScrollRef}
                className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-8 space-y-4"
              >
                {/* Empty State when no messages exist */}
                {displayMessages.length === 0 && (
                  <div className="m-auto flex flex-col items-center justify-center p-8 text-center max-w-sm rounded-2xl border border-border/60 bg-card/40 backdrop-blur-xs">
                    <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 mb-3">
                      <MessageCircle size={24} />
                    </div>
                    <h3 className="text-sm font-bold text-foreground">
                      Conversation Initialized
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                      Customer #{formatPhone(selected.customerPhone)} is open.
                      Free-form replies require active customer activity within
                      24 hours. You can initiate or re-engage with an approved
                      Meta template.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowQuickTemplate(true)}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 transition cursor-pointer"
                    >
                      <Zap size={13} />
                      <span>Send Approved Template</span>
                    </button>
                  </div>
                )}

                {/* Message Bubble Stream */}
                {displayMessages.length > 0 && (
                  <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-end gap-3.5">
                    <div className="mb-2 flex items-center justify-center gap-1.5 text-[10.5px] font-medium text-muted-foreground">
                      <Clock3 size={12} />
                      <span>Meta delivery statuses update automatically</span>
                    </div>

                    {displayMessages.map((entry) => {
                      const outbound = entry.direction === "OUTBOUND";
                      const call = isCallMessage(entry.metadata);
                      const isNewBubble = Boolean(
                        (entry as { isNew?: boolean }).isNew,
                      );
                      const imgUrl = getMessageImageUrl(entry.metadata);

                      return (
                        <div
                          key={entry.id}
                          className={`flex ${outbound ? "justify-end" : "justify-start"} ${
                            isNewBubble ? "animate-wa-bubble" : ""
                          }`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-3 text-xs shadow-md transition ${
                              outbound
                                ? "rounded-br-xs bg-emerald-950/40 border border-emerald-500/30 text-emerald-50"
                                : "rounded-bl-xs bg-card/90 border border-border/80 text-foreground"
                            }`}
                          >
                            {/* Sender Info & Time */}
                            <div className="mb-1.5 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              {call && (
                                <PhoneCall
                                  size={11}
                                  className="text-violet-400"
                                />
                              )}
                              <span>
                                {outbound
                                  ? "Sonrat Voice / AI Agent"
                                  : "Customer"}
                              </span>
                              <span className="font-normal normal-case opacity-70">
                                {formatTime(entry.createdAt)}
                              </span>
                            </div>

                            {/* Shared Image Attachment inside Bubble */}
                            {imgUrl && (
                              <div className="mb-2 overflow-hidden rounded-xl border border-white/10 bg-black/30">
                                <img
                                  src={imgUrl}
                                  alt={entry.body || "Shared photo"}
                                  className="max-h-64 w-full cursor-zoom-in object-contain rounded-lg transition hover:scale-[1.01]"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: imgUrl,
                                      caption: entry.body || undefined,
                                    })
                                  }
                                  loading="lazy"
                                />
                              </div>
                            )}

                            {/* Message Body or Template */}
                            {entry.body ? (
                              <p className="whitespace-pre-wrap break-words leading-relaxed text-xs">
                                {entry.body}
                              </p>
                            ) : entry.templateName ? (
                              <TemplateMessageBubble
                                name={entry.templateName}
                              />
                            ) : !imgUrl ? (
                              <p className="text-muted-foreground italic">
                                Message delivered
                              </p>
                            ) : null}

                            {/* Status & Delivery Receipt */}
                            <div className="mt-1.5 flex items-center justify-end gap-1 text-[9.5px] text-muted-foreground">
                              <span>{entry.status}</span>
                              {outbound &&
                                (entry.status === "READ" ? (
                                  <CheckCheck
                                    size={12}
                                    className="text-emerald-400"
                                  />
                                ) : entry.status === "DELIVERED" ? (
                                  <CheckCheck
                                    size={12}
                                    className="text-muted-foreground"
                                  />
                                ) : (
                                  <Check
                                    size={12}
                                    className="text-muted-foreground"
                                  />
                                ))}
                            </div>

                            {/* Error Message if failed */}
                            {entry.errorMessage && (
                              <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-500/10 border border-rose-500/20 p-2 text-[11px] text-rose-300">
                                <AlertTriangle
                                  size={12}
                                  className="mt-0.5 shrink-0"
                                />
                                <span>{entry.errorMessage}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {/* Bottom Scroll Anchor for Millisecond Snapping */}
                    <div
                      ref={chatEndRef}
                      className="h-0.5 w-full opacity-0 pointer-events-none"
                    />
                  </div>
                )}
              </div>

              {/* Composer Box */}
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSendMessage();
                }}
                className="shrink-0 border-t border-border/60 bg-card/60 p-4 backdrop-blur-md"
              >
                <div className="mx-auto max-w-3xl space-y-2.5">
                  {/* Meta 24-hour Window Status Notification Strip */}
                  <div
                    className={`flex items-center justify-between rounded-lg px-3 py-1.5 text-[11px] ${
                      windowStatus.isOpen
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      {windowStatus.isOpen ? (
                        <>
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                          <span>{windowStatus.subtext}</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle
                            size={13}
                            className="shrink-0 text-amber-400"
                          />
                          <span>
                            Meta 24-hour customer window expired. Free-form text
                            may fail.
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setShowQuickTemplate(true)}
                      className="font-semibold text-primary underline underline-offset-2 hover:opacity-80 transition cursor-pointer"
                    >
                      Use Template
                    </button>
                  </div>

                  {/* Attached Image Preview Chip */}
                  {attachedImage && (
                    <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-2 backdrop-blur-md">
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-border/80 bg-background/60">
                        <img
                          src={attachedImage.previewUrl}
                          alt="Attachment preview"
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <ImageIcon size={13} className="text-emerald-400" />
                          <span className="truncate">
                            {attachedImage.name || "Photo ready to send"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                          Add a caption below or press Enter to send
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (attachedImage.previewUrl.startsWith("blob:")) {
                            URL.revokeObjectURL(attachedImage.previewUrl);
                          }
                          setAttachedImage(null);
                        }}
                        className="grid h-7 w-7 place-items-center rounded-lg text-muted-foreground hover:bg-white/10 hover:text-foreground transition cursor-pointer"
                        title="Remove image"
                        aria-label="Remove image"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}

                  {/* Input Row - Symmetrical Height (h-11 for attach, input & send button) */}
                  <div className="flex items-center gap-2.5">
                    {/* Hidden Native File Input */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={handleFileSelect}
                    />

                    {/* Attach Image Button */}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition cursor-pointer ${
                        attachedImage
                          ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-400"
                          : "border-border/80 bg-background/90 text-muted-foreground hover:text-foreground hover:border-primary/50 hover:bg-white/[0.04]"
                      }`}
                      title="Attach photo / image"
                      aria-label="Attach photo"
                    >
                      <ImageIcon size={18} />
                    </button>

                    <input
                      type="text"
                      value={composer}
                      onChange={(event) => setComposer(event.target.value)}
                      onPaste={handlePaste}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSendMessage();
                        }
                      }}
                      className="h-11 flex-1 rounded-xl border border-border/80 bg-background/90 px-4 text-xs text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/15"
                      placeholder={
                        attachedImage
                          ? "Add a caption for this photo… (Press Enter to send)"
                          : "Type a WhatsApp message… (Press Enter to send)"
                      }
                      aria-label="Message"
                    />

                    <button
                      type="submit"
                      disabled={!composer.trim() && !attachedImage}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground font-semibold transition hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm cursor-pointer"
                      aria-label="Send message"
                      title="Send message (Enter)"
                    >
                      <Send size={15} />
                    </button>
                  </div>
                </div>
              </form>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-8 text-center text-muted-foreground">
              <div>
                <MessageSquare
                  className="mx-auto mb-3 text-primary/60"
                  size={36}
                />
                <p className="font-semibold text-foreground">
                  Select a conversation
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Choose a customer chat from the left panel to review messages
                  and reply.
                </p>
              </div>
            </div>
          )}
        </main>

        {/* Right Column: Customer Context */}
        <aside className="hidden min-h-0 overflow-y-auto bg-card/25 p-4 lg:block space-y-4">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
            Customer Context
          </p>

          {selected ? (
            <div className="space-y-4">
              {/* Customer Hero Card */}
              <div className="rounded-2xl border border-border/70 bg-card/60 p-4 backdrop-blur-xs">
                <div className="flex items-center gap-3">
                  <ContactAvatar
                    name={selected.contact?.name}
                    phone={selected.customerPhone}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground truncate">
                      {selected.contact?.name &&
                      selected.contact.name.toLowerCase() !== "customer"
                        ? selected.contact.name
                        : "WhatsApp Contact"}
                    </p>
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{formatPhone(selected.customerPhone)}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(selected.customerPhone)}
                        className="text-muted-foreground hover:text-foreground transition cursor-pointer"
                        title="Copy phone"
                      >
                        <Copy size={12} />
                      </button>
                      {copiedPhone && (
                        <span className="text-[10px] text-emerald-400 font-semibold">
                          Copied!
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Connected WhatsApp Account Status */}
              <div className="rounded-xl border border-border/70 bg-card/60 p-3.5 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <WhatsAppIcon size={14} className="text-emerald-400" />
                  <span>WhatsApp Account</span>
                </div>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-xs font-medium text-foreground">
                    {formatPhone(
                      activeConnection.displayPhoneNumber ||
                        activeConnection.phoneNumberId,
                    )}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Verified
                  </span>
                </div>
              </div>

              {/* Meta 24-hour Session Window Card */}
              <div className="rounded-xl border border-border/70 bg-card/60 p-3.5 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Clock size={14} className="text-primary" />
                  <span>24-Hour Messaging Window</span>
                </div>
                <div className="mt-2.5">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                      windowStatus.isOpen
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        windowStatus.isOpen
                          ? "bg-emerald-400 animate-pulse"
                          : "bg-amber-400"
                      }`}
                    />
                    {windowStatus.label}
                  </span>
                  <p className="mt-1.5 text-[11px] text-muted-foreground leading-snug">
                    {selected.windowExpiresAt
                      ? `Window closes ${formatFullDateTime(selected.windowExpiresAt)}`
                      : "No active inbound message in the past 24 hours."}
                  </p>
                </div>
              </div>

              {/* Linked Voice Activity Card */}
              <div className="rounded-xl border border-border/70 bg-card/60 p-3.5 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <PhoneCall size={14} className="text-primary" />
                  <span>Linked Voice Activity</span>
                </div>
                {selected.calls?.length ? (
                  <div className="mt-3 space-y-2.5">
                    {selected.calls.slice(-3).map((call) => (
                      <div
                        key={call.id}
                        className="rounded-lg border border-border/50 bg-background/50 p-2 text-xs"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-foreground">
                            {call.direction} · {call.status}
                          </span>
                          <span className="text-[10px] text-muted-foreground">
                            {formatTime(call.startedAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                          Agent: {call.agent?.name || "Ava AI Agent"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No linked VoiceLink calls recorded yet.
                  </p>
                )}
              </div>

              {/* Automation & Agent Assignment */}
              <div className="rounded-xl border border-border/70 bg-card/60 p-3.5 backdrop-blur-xs">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Bot size={14} className="text-primary" />
                  <span>Assigned Automation</span>
                </div>
                <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
                  Voice orders, WhatsApp notifications, and customer support are
                  automatically routed through the organization’s published AI
                  Agent.
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-muted-foreground">
              Select a chat to inspect linked VoiceLink calls, customer
              identity, and Meta window details.
            </p>
          )}
        </aside>
      </div>

      {/* Quick Send Template Drawer (Uses standard Sonrat WorkspacePanel like AI Agent creation form) */}
      <WorkspacePanel
        isOpen={showQuickTemplate && Boolean(selected)}
        onClose={() => {
          setShowQuickTemplate(false);
          setQuickTemplateName("");
          setQuickVariablesMap({});
        }}
        title="Send WhatsApp Template"
        subtitle="Customer Re-engagement"
        description={
          selected
            ? `Dispatch a Meta-approved template directly to ${formatPhone(selected.customerPhone)}.`
            : "Dispatch an approved template message."
        }
        widthClass="w-full sm:w-[92vw] max-w-[640px]"
      >
        <div className="sonrat-form agent-config-form flex h-full flex-col justify-between bg-card text-foreground">
          <div className="agent-canvas-surface flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* Recipient Details Card */}
            <section className="agent-card-surface space-y-3 rounded-xl border border-border/70 p-4 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                    <User className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Recipient Information
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Direct WhatsApp customer phone destination
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                    windowStatus.isOpen
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                      : "bg-amber-500/10 text-amber-300 border border-amber-500/20"
                  }`}
                >
                  {windowStatus.label}
                </span>
              </div>

              <div className="rounded-lg bg-background/60 border border-border/50 p-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">
                  {selected?.contact?.name || "Customer"}
                </span>
                <span className="font-mono text-muted-foreground">
                  {formatPhone(selected?.customerPhone)}
                </span>
              </div>
            </section>

            {/* Template Selection Card */}
            <section className="agent-card-surface space-y-4 rounded-xl border border-border/70 p-4 shadow-2xs">
              <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                  <Zap className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Select Meta Approved Template
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Templates bypass the 24-hour customer window
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-foreground">
                  Template Name <span className="text-primary">*</span>
                </label>
                <CustomSelect
                  value={quickTemplateName}
                  onChange={(val) => {
                    setQuickTemplateName(val);
                    setQuickVariablesMap({});
                  }}
                  options={[
                    { value: "", label: "Select an approved template…" },
                    ...approvedTemplates.map((item) => ({
                      value: item.name,
                      label: item.name,
                      description: `${item.category} · ${item.language}`,
                    })),
                  ]}
                  placeholder="Select an approved template…"
                />
                {approvedTemplates.length === 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                    <AlertTriangle
                      size={14}
                      className="mt-0.5 shrink-0 text-amber-400"
                    />
                    <span>
                      No approved templates are available. Open the{" "}
                      <Link
                        href="/whatsapp/templates"
                        className="font-semibold text-amber-100 underline underline-offset-2"
                      >
                        WhatsApp template library
                      </Link>{" "}
                      to sync or prepare one.
                    </span>
                  </div>
                )}
              </div>

              {/* Template Body Preview */}
              {selectedQuickTemplate && (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-semibold text-foreground">
                    Message Preview
                  </label>
                  <div className="rounded-xl border border-emerald-500/25 bg-[#e7f7ef] p-3.5 text-xs shadow-inner">
                    <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      <span>WhatsApp preview</span>
                      <span>
                        {selectedQuickTemplate.language} ·{" "}
                        {selectedQuickTemplate.category}
                      </span>
                    </div>
                    <div className="max-w-[92%] rounded-lg rounded-tl-sm bg-white px-3 py-2.5 font-sans text-xs text-slate-800 shadow-sm">
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {renderTemplatePreview(
                          selectedQuickTemplate.body,
                          quickPreviewVariables,
                        )}
                      </p>
                      <div className="mt-1 text-right text-[9px] leading-none text-slate-400">
                        {formatTime(previewTime.toISOString())} ✓✓
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Dynamic Variables Inputs (Only shown when template actually has variables!) */}
              {selectedQuickTemplate && quickVariableIndices.length > 0 ? (
                <div className="space-y-3 pt-2 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-foreground">
                      Template Variables
                    </label>
                    <span className="text-[11px] text-muted-foreground">
                      {quickVariableIndices.length} parameter
                      {quickVariableIndices.length === 1 ? "" : "s"} required
                    </span>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {quickVariableIndices.map((idx) => {
                      const automaticName = isCustomerNameVariable(idx);
                      return (
                        <div key={idx} className="space-y-1">
                          <span className="block text-[11px] font-medium text-muted-foreground">
                            {automaticName
                              ? "Customer name (automatic)"
                              : `Parameter {{${idx}}}`}
                          </span>
                          <input
                            type="text"
                            disabled={automaticName}
                            value={
                              automaticName
                                ? selected?.contact?.name || "Customer"
                                : quickVariablesMap[idx] || ""
                            }
                            onChange={(e) =>
                              setQuickVariablesMap((prev) => ({
                                ...prev,
                                [idx]: e.target.value,
                              }))
                            }
                            placeholder={
                              automaticName
                                ? "Resolved from this conversation"
                                : `Value for {{${idx}}}`
                            }
                            className="w-full rounded-xl border border-border/80 bg-background px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : selectedQuickTemplate ? (
                <div className="rounded-lg bg-background/50 border border-border/40 p-2.5 text-xs text-muted-foreground flex items-center gap-2">
                  <Check size={14} className="text-emerald-400 shrink-0" />
                  <span>
                    This template has no dynamic parameters and is ready to
                    send.
                  </span>
                </div>
              ) : null}
            </section>
          </div>

          {/* Sticky Drawer Footer */}
          <footer className="agent-footer-surface border-t border-border px-5 py-4">
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowQuickTemplate(false);
                  setQuickTemplateName("");
                  setQuickVariablesMap({});
                }}
                className="rounded-xl border border-border/70 bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  !quickTemplateName || sendQuickTemplateMutation.isPending
                }
                onClick={() => sendQuickTemplateMutation.mutate()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 transition cursor-pointer"
              >
                {sendQuickTemplateMutation.isPending ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Sending…</span>
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    <span>Send Template</span>
                  </>
                )}
              </button>
            </div>
          </footer>
        </div>
      </WorkspacePanel>

      {/* Bulk Broadcast Drawer (Uses standard Sonrat WorkspacePanel like AI Agent creation form) */}
      <WorkspacePanel
        isOpen={showBulk}
        onClose={() => {
          setShowBulk(false);
          setBulkPhones("");
          setBulkTemplate("");
          setBulkVariablesMap({});
        }}
        title="Bulk Template Broadcast"
        subtitle="Campaign & Operations"
        description="Queue approved template deliveries for customer numbers with opt-in tracking."
        widthClass="w-full sm:w-[92vw] max-w-[680px]"
      >
        <div className="sonrat-form agent-config-form flex h-full flex-col justify-between bg-card text-foreground">
          <div className="agent-canvas-surface flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
            {/* Recipient Numbers Card */}
            <section className="agent-card-surface space-y-3 rounded-xl border border-border/70 p-4 shadow-2xs">
              <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Target Customer Numbers
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Enter numbers separated by lines, commas, or semicolons
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <textarea
                  value={bulkPhones}
                  onChange={(event) => setBulkPhones(event.target.value)}
                  className="min-h-28 w-full rounded-xl border border-border/80 bg-background px-3.5 py-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 font-mono"
                  placeholder="919876543210&#10;919812345678"
                />
                <p className="text-[11px] text-muted-foreground">
                  Include country code (e.g. 91 for India, 1 for US).
                </p>
              </div>
            </section>

            {/* Template Card */}
            <section className="agent-card-surface space-y-4 rounded-xl border border-border/70 p-4 shadow-2xs">
              <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Approved Template Configuration
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Choose template and define variable replacements
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-foreground">
                  Approved Meta Template <span className="text-primary">*</span>
                </label>
                <CustomSelect
                  value={bulkTemplate}
                  onChange={(val) => {
                    setBulkTemplate(val);
                    setBulkVariablesMap({});
                  }}
                  options={[
                    { value: "", label: "Select template…" },
                    ...approvedTemplates.map((item) => ({
                      value: item.name,
                      label: item.name,
                      description: `${item.language} · ${item.category}`,
                    })),
                  ]}
                  placeholder="Select template…"
                />
                {approvedTemplates.length === 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
                    <AlertTriangle
                      size={14}
                      className="mt-0.5 shrink-0 text-amber-400"
                    />
                    <span>
                      No approved templates are available. Open the{" "}
                      <Link
                        href="/whatsapp/templates"
                        className="font-semibold text-amber-100 underline underline-offset-2"
                      >
                        WhatsApp template library
                      </Link>{" "}
                      to sync or prepare one.
                    </span>
                  </div>
                )}
              </div>

              {/* Template Preview */}
              {selectedBulkTemplate && (
                <div className="space-y-2 pt-1">
                  <label className="block text-xs font-semibold text-foreground">
                    Message Preview
                  </label>
                  <div className="rounded-xl border border-emerald-500/25 bg-[#e7f7ef] p-3.5 text-xs shadow-inner">
                    <div className="mb-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      <span>WhatsApp preview</span>
                      <span>
                        {selectedBulkTemplate.language} ·{" "}
                        {selectedBulkTemplate.category}
                      </span>
                    </div>
                    <div className="max-w-[92%] rounded-lg rounded-tl-sm bg-white px-3 py-2.5 font-sans text-xs text-slate-800 shadow-sm">
                      <p className="whitespace-pre-wrap leading-relaxed">
                        {renderTemplatePreview(
                          selectedBulkTemplate.body,
                          bulkPreviewVariables,
                        )}
                      </p>
                      <div className="mt-1 text-right text-[9px] leading-none text-slate-400">
                        {formatTime(previewTime.toISOString())} ✓✓
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Variables */}
              {selectedBulkTemplate && bulkVariableIndices.length > 0 ? (
                <div className="space-y-3 pt-2 border-t border-border/60">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-foreground">
                      Template Variables
                    </label>
                    <span className="text-[11px] text-muted-foreground">
                      {bulkVariableIndices.length} parameter
                      {bulkVariableIndices.length === 1 ? "" : "s"} required
                    </span>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {bulkVariableIndices.map((idx) => {
                      const automaticName = isCustomerNameVariable(idx);
                      return (
                        <div key={idx} className="space-y-1">
                          <span className="block text-[11px] font-medium text-muted-foreground">
                            {automaticName
                              ? "Customer name (automatic)"
                              : `Parameter {{${idx}}}`}
                          </span>
                          <input
                            type="text"
                            disabled={automaticName}
                            value={
                              automaticName
                                ? "Automatic per recipient"
                                : bulkVariablesMap[idx] || ""
                            }
                            onChange={(e) =>
                              setBulkVariablesMap((prev) => ({
                                ...prev,
                                [idx]: e.target.value,
                              }))
                            }
                            placeholder={
                              automaticName
                                ? "Resolved per recipient"
                                : `Value for {{${idx}}}`
                            }
                            className="w-full rounded-xl border border-border/80 bg-background px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : selectedBulkTemplate ? (
                <div className="rounded-lg bg-background/50 border border-border/40 p-2.5 text-xs text-muted-foreground flex items-center gap-2">
                  <Check size={14} className="text-emerald-400 shrink-0" />
                  <span>
                    This template has no dynamic parameters and is ready to
                    send.
                  </span>
                </div>
              ) : null}

              {/* Compliance Note */}
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-300">
                <AlertTriangle
                  size={15}
                  className="mt-0.5 shrink-0 text-amber-400"
                />
                <span>
                  Meta approval and customer consent are required. Recipient
                  delivery is logged individually in audit trails.
                </span>
              </div>
            </section>
          </div>

          {/* Sticky Drawer Footer */}
          <footer className="agent-footer-surface border-t border-border px-5 py-4">
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowBulk(false);
                  setBulkPhones("");
                  setBulkTemplate("");
                  setBulkVariablesMap({});
                }}
                className="rounded-xl border border-border/70 bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-accent transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!bulkTemplate || !bulkPhones.trim() || bulk.isPending}
                onClick={() => bulk.mutate()}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40 transition cursor-pointer"
              >
                {bulk.isPending ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Queueing…</span>
                  </>
                ) : (
                  <>
                    <Send size={14} />
                    <span>Queue Broadcast</span>
                  </>
                )}
              </button>
            </div>
          </footer>
        </div>
      </WorkspacePanel>

      {/* Lightbox Image Preview Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4 animate-in fade-in duration-150"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl border border-border/60 bg-card p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              className="absolute top-4 right-4 z-10 grid h-8 w-8 place-items-center rounded-full bg-black/70 text-white hover:bg-black/90 transition cursor-pointer"
              aria-label="Close photo preview"
            >
              <X size={16} />
            </button>

            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption || "Full size photo"}
              className="max-h-[75vh] w-auto max-w-full rounded-xl object-contain mx-auto"
            />

            {lightboxImage.caption && (
              <div className="mt-2.5 p-1 text-center text-xs text-foreground/90">
                <p className="font-medium">{lightboxImage.caption}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
