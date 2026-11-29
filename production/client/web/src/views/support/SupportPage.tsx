"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  X,
  Clock,
  Copy,
  ExternalLink,
  Headphones,
  Layers,
  PhoneCall,
  PhoneForwarded,
  Plus,
  RefreshCw,
  FileText,
  Search,
  TicketCheck,
  User,
  Users,
  Trash2,
  VolumeX,
} from "lucide-react";
import DataTable, {
  DataTableActionMenu,
  type DataTableColumn,
  type DataTableSortState,
} from "@/components/common/DataTable";
import Pagination from "@/components/common/Pagination";
import WorkspacePanel from "@/components/common/workspacepanel/WorkspacePanel";
import PermissionGate from "@/components/security/PermissionGate";
import FilterDropdown from "@/components/ui/FilterDropdown";
import StatusFilterDropdown, {
  type StatusFilterOption,
} from "@/components/ui/StatusFilterDropdown";
import { DeleteModal, useToast } from "@/components/ui";
import {
  FilterToolbar,
  FilterToolbarTabs,
  FilterToolbarTabButton,
  FilterToolbarSearch,
  FilterToolbarSelect,
  FilterToolbarRefresh,
  FilterToolbarSummary,
} from "@/components/common/FilterToolbar";
import { useAuth } from "@/hooks/use-auth";
import { useTaxonomyOptions } from "@/hooks/use-taxonomy-options";
import { formatDate, formatDuration, titleCase } from "@/lib/utils";
import { callsApi, type CallTranscriptResponse } from "@/services/api/calls";
import { contactsApi } from "@/services/api/contacts";
import { settingsApi } from "@/services/api/settings";
import { supportApi, type Ticket } from "@/services/api/support";
import type { Contact, OrgMember } from "@/lib/types";
import cx from "@/utils/cx";

const STATUS_OPTIONS: StatusFilterOption[] = [
  {
    value: "",
    label: "All Status",
    description: "Show every AI-created support ticket",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
  { value: "new", label: "New complaint", description: "Newly recorded and awaiting triage", dotClass: "bg-rose-500", textClass: "text-rose-700" },
  {
    value: "open",
    label: "Open",
    description: "New complaints raised by callers",
    dotClass: "bg-amber-500",
    textClass: "text-amber-700",
  },
  {
    value: "pending",
    label: "Pending",
    description: "Waiting for follow-up or admin action",
    dotClass: "bg-sky-500",
    textClass: "text-sky-700",
  },
  { value: "in_progress", label: "In progress", description: "Actively being handled", dotClass: "bg-indigo-500", textClass: "text-indigo-700" },
  { value: "awaiting_human", label: "Awaiting human action", description: "Needs an authorized team action", dotClass: "bg-violet-500", textClass: "text-violet-700" },
  {
    value: "resolved",
    label: "Resolved",
    description: "Resolution saved",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-700",
  },
  {
    value: "closed",
    label: "Closed",
    description: "Completed and archived",
    dotClass: "bg-slate-500",
    textClass: "text-foreground",
  },
];

const CATEGORY_OPTIONS = [
  "general",
  "billing",
  "technical",
  "account",
  "telephony",
  "refund",
  "order",
];

const PRIORITY_OPTIONS: StatusFilterOption[] = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

type TicketEvidence = {
  transcript?: CallTranscriptResponse;
  recordingUrl?: string | null;
  loading: boolean;
  error?: string | null;
};

function ticketNumber(ticket: Ticket) {
  return `TCK-${ticket.id.slice(0, 8).toUpperCase()}`;
}

function customerName(ticket: Ticket) {
  return ticket.contact?.name || "Unknown customer";
}

function customerPhone(ticket: Ticket) {
  return (
    ticket.customerPhone || ticket.contact?.normalizedPhone || ticket.contact?.rawPhone || "No phone captured"
  );
}

function statusBadge(status: Ticket["status"]) {
  if (status === "new" || status === "in_progress" || status === "awaiting_human") {
    return <span className="inline-flex h-6 items-center rounded-full border border-primary/30 bg-primary/10 px-2 text-[11px] font-semibold text-primary">{titleCase(status)}</span>;
  }
  if (status === "resolved") {
    return (
      <span className="inline-grid h-6 w-[84px] grid-cols-[14px_1fr] items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 pl-1.5 pr-1.5 text-[11px] font-semibold leading-none text-emerald-400 shadow-2xs ring-1 ring-inset ring-emerald-500/20 scale-95 origin-left">
        <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-500 text-white">
          <CheckCircle2 size={8} />
        </span>
        <span className="block text-center truncate">Resolved</span>
      </span>
    );
  }
  if (status === "pending") {
    return (
      <span className="inline-grid h-6 w-[84px] grid-cols-[14px_1fr] items-center rounded-full border border-sky-500/30 bg-sky-500/10 pl-1.5 pr-1.5 text-[11px] font-semibold leading-none text-sky-400 shadow-2xs ring-1 ring-inset ring-sky-500/20 scale-95 origin-left">
        <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-sky-500 text-white">
          <Clock size={8} />
        </span>
        <span className="block text-center truncate">Pending</span>
      </span>
    );
  }
  if (status === "open") {
    return (
      <span className="inline-grid h-6 w-[84px] grid-cols-[14px_1fr] items-center rounded-full border border-amber-500/30 bg-amber-500/10 pl-1.5 pr-1.5 text-[11px] font-semibold leading-none text-amber-400 shadow-2xs ring-1 ring-inset ring-amber-500/20 scale-95 origin-left">
        <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-amber-500 text-white">
          <AlertTriangle size={8} />
        </span>
        <span className="block text-center truncate">Open</span>
      </span>
    );
  }
  return (
    <span className="inline-grid h-6 w-[84px] grid-cols-[14px_1fr] items-center rounded-full border border-slate-700/60 bg-slate-800/60 pl-1.5 pr-1.5 text-[11px] font-semibold leading-none text-slate-300 shadow-2xs ring-1 ring-inset ring-slate-700/40 scale-95 origin-left">
      <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-slate-500 text-white">
        <TicketCheck size={8} />
      </span>
      <span className="block text-center truncate">Closed</span>
    </span>
  );
}

function priorityClass(priority: Ticket["priority"]) {
  switch (priority) {
    case "urgent":
      return "bg-rose-500/10 text-rose-400 ring-1 ring-rose-500/30";
    case "high":
      return "bg-amber-500/10 text-amber-400 ring-1 ring-amber-500/30";
    case "low":
      return "bg-slate-500/10 text-slate-400 ring-1 ring-slate-500/30";
    default:
      return "bg-slate-500/10 text-slate-300 ring-1 ring-slate-500/30";
  }
}

type SupportTicketSection = {
  id: number;
  key: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
};

const TICKET_SECTIONS: SupportTicketSection[] = [
  {
    id: 0,
    key: "complaint",
    title: "Complaint & Details",
    shortTitle: "Complaint",
    subtitle: "Customer statement, issue summary, priority, and category",
    icon: FileText,
  },
  {
    id: 1,
    key: "evidence",
    title: "Server Call Evidence",
    shortTitle: "Evidence",
    subtitle: "Telephony recording playback and turn-by-turn dialogue",
    icon: Headphones,
  },
  {
    id: 2,
    key: "resolution",
    title: "Resolution & Workflow",
    shortTitle: "Resolution",
    subtitle: "Ticket status, assignee, SLA due date, and knowledge memory",
    icon: CheckCircle2,
  },
  {
    id: 3,
    key: "timeline",
    title: "Ticket Timeline",
    shortTitle: "Timeline",
    subtitle: "Audit log of status updates and historical events",
    icon: Clock,
  },
];

export default function SupportPage() {
  const { toast } = useToast();
  const { can } = useAuth();
  const statusOptions = useTaxonomyOptions("CUSTOMER_SUPPORT", "TICKET_STATUS", STATUS_OPTIONS);
  const categoryOptions = useTaxonomyOptions(
    "CUSTOMER_SUPPORT",
    "TICKET_CATEGORY",
    CATEGORY_OPTIONS.map((value) => ({ value, label: titleCase(value) })),
  );
  const priorityOptions = useTaxonomyOptions(
    "CUSTOMER_SUPPORT",
    "TICKET_PRIORITY",
    PRIORITY_OPTIONS,
  );

  useEffect(() => {
    const onNewTicket = () => setNewTicketOpen(true);
    window.addEventListener("sonrat-open-new-ticket", onNewTicket);
    return () => window.removeEventListener("sonrat-open-new-ticket", onNewTicket);
  }, []);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [evidence, setEvidence] = useState<TicketEvidence>({
    loading: false,
    recordingUrl: null,
  });
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(0);
  const [pageCursors, setPageCursors] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sortState, setSortState] = useState<DataTableSortState>(null);
  const [ticketStatus, setTicketStatus] = useState<Ticket["status"]>("open");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDescription, setTicketDescription] = useState("");
  const [ticketCategory, setTicketCategory] = useState("general");
  const [ticketPriority, setTicketPriority] = useState<Ticket["priority"]>("normal");
  const [resolution, setResolution] = useState("");
  const [followUpAction, setFollowUpAction] = useState("");
  const [followUpScheduledAt, setFollowUpScheduledAt] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [activeSection, setActiveSection] = useState(0);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const activeSectionMeta = TICKET_SECTIONS[activeSection] ?? TICKET_SECTIONS[0]!;
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [newTicketErrors, setNewTicketErrors] = useState<Record<string, string>>({});
  const [newSubject, setNewSubject] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newCategory, setNewCategory] = useState("general");
  const [newPriority, setNewPriority] = useState<Ticket["priority"]>("normal");
  const [newContactId, setNewContactId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerOptions, setCustomerOptions] = useState<Contact[]>([]);
  const [members, setMembers] = useState<OrgMember[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Ticket | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const ticketRequestVersion = useRef(0);
  const savingRef = useRef(false);
  const evidenceRequestVersion = useRef(0);

  const notify = useCallback(
    (type: "success" | "error" | "info", title: string) =>
      toast({
        title,
        variant:
          type === "error" ? "destructive" : type === "success" ? "success" : "default",
      }),
    [toast],
  );

  const createTicket = useCallback(async () => {
    const nextErrors: Record<string, string> = {};
    if (!newSubject.trim()) {
      nextErrors["subject"] = "Ticket subject is required.";
    }
    if (!newDescription.trim()) {
      nextErrors["description"] = "Ticket description is required.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setNewTicketErrors(nextErrors);
      requestAnimationFrame(() => {
        const firstInvalid = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (firstInvalid) {
          firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
          firstInvalid.focus();
        }
      });
      return;
    }

    setSaving(true);
    setNewTicketErrors({});
    try {
      const ticket = await supportApi.create(
        {
          subject: newSubject.trim(),
          description: newDescription.trim(),
          category: newCategory,
          priority: newPriority,
          contactId: newContactId,
        },
        `dashboard-ticket:${crypto.randomUUID()}`,
      );
      setNewTicketOpen(false);
      setNewTicketErrors({});
      setNewSubject("");
      setNewDescription("");
      setNewCategory("general");
      setNewPriority("normal");
      setNewContactId(null);
      setCustomerSearch("");
      setPage(0);
      setPageCursors([undefined]);
      setTickets((prev) => [ticket, ...prev].slice(0, pageSize));
      notify("success", `${ticketNumber(ticket)} created`);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not create ticket");
    } finally {
      setSaving(false);
    }
  }, [
    newCategory,
    newContactId,
    newDescription,
    newPriority,
    newSubject,
    notify,
    pageSize,
  ]);

  useEffect(() => {
    if (!newTicketOpen || !can("contacts.read")) return;
    const timer = window.setTimeout(() => {
      void contactsApi
        .list({ limit: 25, search: customerSearch.trim() || undefined })
        .then((response) => setCustomerOptions(response.items))
        .catch(() => setCustomerOptions([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [can, customerSearch, newTicketOpen]);

  useEffect(() => {
    if (!can("support.tickets.assign")) return;
    void settingsApi
      .listMembers()
      .then((response) => setMembers(response.items))
      .catch(() => setMembers([]));
  }, [can]);

  const loadTickets = useCallback(
    async (options?: { silent?: boolean }) => {
      const requestVersion = ++ticketRequestVersion.current;
      if (!options?.silent) setLoading(true);
      try {
        const response = await supportApi.list({
          limit: pageSize,
          cursor: pageCursors[page],
          search: search.trim() || undefined,
          status: status || undefined,
          category: category || undefined,
        });
        if (requestVersion !== ticketRequestVersion.current) return;
        setTickets(response.items);
        setNextCursor(response.nextCursor);
        setSelectedTicket((prev) => {
          if (!prev) return prev;
          if (savingRef.current) return prev;
          const fresh = response.items.find((item) => item.id === prev.id);
          if (!fresh) return prev;
          setTicketStatus(fresh.status);
          return fresh;
        });
      } catch (error) {
        notify(
          "error",
          error instanceof Error ? error.message : "Could not load support tickets",
        );
      } finally {
        if (!options?.silent) setLoading(false);
      }
    },
    [category, notify, page, pageCursors, pageSize, search, status],
  );

  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void loadTickets({ silent: true });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [loadTickets]);

  const totalPages = Math.max(1, page + (nextCursor ? 2 : 1));
  const startIdx = tickets.length === 0 ? 0 : page * pageSize + 1;
  const endIdx = page * pageSize + tickets.length;
  const resetPagination = useCallback(() => {
    setPage(0);
    setPageCursors([undefined]);
  }, []);

  const openTicket = useCallback(async (ticket: Ticket) => {
    setActiveSection(0);
    setMobileSummaryOpen(false);
    const evidenceVersion = ++evidenceRequestVersion.current;
    setSelectedTicket(ticket);
    setTicketStatus(ticket.status);
    setTicketSubject(ticket.subject);
    setTicketDescription(ticket.description);
    setTicketCategory(ticket.category);
    setTicketPriority(ticket.priority);
    setResolution(ticket.resolution || "");
    setDueAt(ticket.dueAt ? ticket.dueAt.slice(0, 16) : "");
    setEvidence({ loading: Boolean(ticket.callId), recordingUrl: null });
    if (!ticket.callId) return;
    try {
      const [transcriptResult, recordingResult] = await Promise.allSettled([
        callsApi.transcript(ticket.callId),
        callsApi.recording(ticket.callId),
      ]);
      if (evidenceVersion !== evidenceRequestVersion.current) return;
      setEvidence({
        loading: false,
        transcript:
          transcriptResult.status === "fulfilled" ? transcriptResult.value : undefined,
        recordingUrl:
          recordingResult.status === "fulfilled"
            ? recordingResult.value.streamPath
            : null,
        error:
          transcriptResult.status === "rejected" && recordingResult.status === "rejected"
            ? "Call evidence is not available for this ticket yet."
            : null,
      });
    } catch {
      if (evidenceVersion !== evidenceRequestVersion.current) return;
      setEvidence({
        loading: false,
        recordingUrl: null,
        error: "Call evidence is not available for this ticket yet.",
      });
    }
  }, []);

  const replaceTicket = useCallback((ticket: Ticket) => {
    setTickets((prev) => prev.map((item) => (item.id === ticket.id ? ticket : item)));
    setSelectedTicket((prev) => (prev?.id === ticket.id ? ticket : prev));
    setTicketStatus(ticket.status);
    setTicketSubject(ticket.subject);
    setTicketDescription(ticket.description);
    setTicketCategory(ticket.category);
    setTicketPriority(ticket.priority);
    setResolution(ticket.resolution || "");
    setDueAt(ticket.dueAt ? ticket.dueAt.slice(0, 16) : "");
  }, []);

  const updateTicket = useCallback(
    async (patch: Partial<Ticket> & { comment?: string }) => {
      if (!selectedTicket) return;
      const nextStatus = patch.status ?? ticketStatus;
      const nextResolution = patch.resolution ?? resolution;
      if (
        (nextStatus === "resolved" || nextStatus === "closed") &&
        !nextResolution.trim()
      ) {
        notify("error", "Add resolution notes before resolving or closing");
        setTicketStatus(selectedTicket.status);
        return;
      }
      savingRef.current = true;
      ticketRequestVersion.current += 1;
      setSaving(true);
      try {
        const latest = await supportApi.get(selectedTicket.id);
        const updated = await supportApi.update(selectedTicket.id, {
          ...patch,
          subject: ticketSubject,
          description: ticketDescription,
          category: ticketCategory,
          priority: ticketPriority,
          dueAt: dueAt ? new Date(dueAt).toISOString() : null,
          resolution: nextResolution || null,
          expectedRevision: latest.revision,
        });
        await loadTickets({ silent: true });
        replaceTicket(updated);
        if (updated.whatsappNotification && "queued" in updated.whatsappNotification) {
          notify("success", "Ticket updated and WhatsApp notification queued");
        } else if (updated.whatsappNotification && "skipped" in updated.whatsappNotification) {
          notify("error", `Ticket updated, but WhatsApp was not sent: ${updated.whatsappNotification.reason}`);
        } else {
          notify("success", "Ticket updated");
        }
      } catch (error) {
        setTicketStatus(selectedTicket.status);
        notify(
          "error",
          error instanceof Error ? error.message : "Could not update ticket",
        );
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [
      dueAt,
      notify,
      replaceTicket,
      resolution,
      selectedTicket,
      ticketCategory,
      ticketDescription,
      ticketPriority,
      ticketSubject,
      ticketStatus,
      loadTickets,
    ],
  );

  const informCustomer = useCallback(async () => {
    if (!selectedTicket) return;
    if (!resolution.trim()) {
      notify("error", "Add resolution notes before calling the customer");
      return;
    }
    savingRef.current = true;
    ticketRequestVersion.current += 1;
    setSaving(true);
    try {
      const updated = await supportApi.informCustomer(selectedTicket.id, {
        resolution,
        comment: `Resolution call requested from dashboard for ${customerPhone(selectedTicket)}`,
      });
      await loadTickets({ silent: true });
      replaceTicket(updated);
      notify("success", "Human-authorized AI follow-up started");
    } catch (error) {
      notify(
        "error",
        error instanceof Error ? error.message : "Could not start resolution call",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [loadTickets, notify, replaceTicket, resolution, selectedTicket]);

  const authorizeFollowUp = useCallback(async () => {
    if (!selectedTicket || !followUpAction.trim()) {
      notify("error", "Describe the human follow-up action first");
      return;
    }
    setSaving(true);
    try {
      const updated = await supportApi.authorizeFollowUp(selectedTicket.id, {
        action: followUpAction.trim(),
        scheduledAt: followUpScheduledAt ? new Date(followUpScheduledAt).toISOString() : null,
      });
      replaceTicket(updated);
      setFollowUpAction("");
      setFollowUpScheduledAt("");
      notify("success", "Human follow-up authorized and audited");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not authorize follow-up");
    } finally {
      setSaving(false);
    }
  }, [followUpAction, followUpScheduledAt, notify, replaceTicket, selectedTicket]);

  const setFollowUpState = useCallback(async (followUpId: string, status: "pending" | "completed" | "cancelled") => {
    if (!selectedTicket) return;
    setSaving(true);
    try {
      const updated = await supportApi.updateFollowUp(selectedTicket.id, followUpId, { status });
      replaceTicket(updated);
      notify("success", `Follow-up marked ${status}`);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not update follow-up");
    } finally {
      setSaving(false);
    }
  }, [notify, replaceTicket, selectedTicket]);

  const requestDeleteTicket = useCallback((ticket: Ticket) => {
    setDeleteError(null);
    setDeleteTarget(ticket);
  }, []);

  const deleteTicket = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    const ticket = deleteTarget;
    try {
      await supportApi.remove(ticket.id);
      setTickets((prev) => prev.filter((item) => item.id !== ticket.id));
      setSelectedTicket((prev) => (prev?.id === ticket.id ? null : prev));
      setDeleteTarget(null);
      notify("success", `${ticketNumber(ticket)} deleted`);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not delete ticket";
      setDeleteError(message);
      notify("error", message);
    } finally {
      setDeleting(false);
    }
  }, [deleteTarget, notify]);

  const cancelDeleteTicket = useCallback(() => {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteError(null);
  }, [deleting]);

  /* Keep the destructive action behind the same confirmation component used by other modules. */
  const deleteModalRow = useMemo(
    () =>
      deleteTarget
        ? {
            ...deleteTarget,
            key: ticketNumber(deleteTarget),
            description: deleteTarget.description,
          }
        : null,
    [deleteTarget],
  );

  const columns: DataTableColumn<Ticket>[] = useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        width: "90px",
        sticky: true,
        stickyLeft: "0px",
        renderCell: (row) => statusBadge(row.status),
      },
      {
        key: "subject",
        label: "Ticket",
        mobilePrimary: true,
        width: "280px",
        sticky: true,
        stickyLeft: "90px",
        sortable: true,
        renderCell: (row) => (
          <div className="flex min-w-0 max-w-[250px] items-center gap-2 py-0.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
              <Headphones size={13} />
            </div>
            <div className="min-w-0 flex-1 overflow-hidden">
              <button
                type="button"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  void openTicket(row);
                }}
                className="block w-full max-w-[210px] text-left text-[12px] font-bold text-foreground underline decoration-border underline-offset-4 hover:decoration-muted-foreground cursor-pointer"
                title={`${ticketNumber(row)} — ${row.subject}`}
              >
                <span className="block truncate">
                  {ticketNumber(row)} · {row.subject}
                </span>
              </button>
            </div>
          </div>
        ),
      },
      {
        key: "customer",
        label: "Customer",
        width: "190px",
        sortable: true,
        renderCell: (row) => (
          <div className="min-w-0 max-w-[170px] overflow-hidden">
            <span className="block truncate text-[12px] font-semibold text-foreground">
              {customerName(row)}
            </span>
            <span className="block truncate font-mono text-[11px] font-medium text-muted-foreground">
              {customerPhone(row)}
            </span>
          </div>
        ),
      },
      {
        key: "category",
        label: "Category",
        width: "110px",
        sortable: true,
        renderCell: (row) => (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-bold tracking-wide bg-muted/60 text-muted-foreground border border-border whitespace-nowrap">
            {titleCase(row.category)}
          </span>
        ),
      },
      {
        key: "priority",
        label: "Priority",
        width: "95px",
        sortable: true,
        renderCell: (row) => (
          <span
            className={cx(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 whitespace-nowrap",
              priorityClass(row.priority),
            )}
          >
            {row.priority.toUpperCase()}
          </span>
        ),
      },
      {
        key: "call",
        label: "Call Evidence",
        width: "140px",
        renderCell: (row) => {
          const s = (row.call?.status || "").toUpperCase();
          const isComplete = s === "COMPLETED" || s === "CONNECTED";
          const dur = row.call ? formatDuration(row.call.durationSeconds) : "No call";
          const callId = row.call?.providerCallId || row.callId || "No linked call";
          return (
            <span
              className={cx(
                "inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap",
                isComplete
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                  : "bg-muted/40 text-muted-foreground border-border",
              )}
              title={`Call ID: ${callId} · Status: ${row.call?.status || "Awaiting"}`}
            >
              <Headphones size={12} className={isComplete ? "text-emerald-400 shrink-0" : "text-muted-foreground shrink-0"} />
              <span className="font-mono">{dur}</span>
              {isComplete && (
                <>
                  <span className="h-1 w-1 rounded-full bg-emerald-400 shrink-0" />
                  <span className="text-[10px] text-emerald-400 font-bold">Verified</span>
                </>
              )}
            </span>
          );
        },
      },
      {
        key: "updatedAt",
        label: "Updated",
        width: "130px",
        sortable: true,
        renderCell: (row) => (
          <span className="text-[12px] font-medium text-muted-foreground whitespace-nowrap">
            {formatDate(row.updatedAt)}
          </span>
        ),
      },
    ],
    [openTicket],
  );

    const renderTicketSummaryCard = () => {
    if (!selectedTicket) return null;
    const assignedMember = members.find((m) => m.user.id === selectedTicket.assigneeUserId);
    const assigneeName = assignedMember?.user.name || assignedMember?.user.email || "Unassigned";
    const callId = selectedTicket.call?.providerCallId || selectedTicket.callId;

    return (
      <div className="agent-card-surface rounded-lg border p-3 shadow-2xs">
        <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
          <span className="text-xs font-semibold text-foreground font-mono">
            {ticketNumber(selectedTicket)}
          </span>
          {statusBadge(ticketStatus)}
        </div>
        <dl className="mt-2.5 space-y-1.5 text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <dt className="shrink-0 text-muted-foreground">Customer</dt>
            <dd className="truncate text-right font-semibold text-foreground" title={customerName(selectedTicket)}>
              {customerName(selectedTicket)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="shrink-0 text-muted-foreground">Phone</dt>
            <dd className="flex items-center gap-1 font-mono text-[11px] text-foreground">
              <span className="truncate">{customerPhone(selectedTicket)}</span>
              {customerPhone(selectedTicket) !== "No phone captured" && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(customerPhone(selectedTicket));
                    notify("success", "Phone number copied");
                  }}
                  className="p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Copy phone"
                >
                  <Copy size={11} />
                </button>
              )}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="shrink-0 text-muted-foreground">Priority</dt>
            <dd className="text-right">
              <span className={cx("inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase", priorityClass(ticketPriority))}>
                {ticketPriority}
              </span>
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="shrink-0 text-muted-foreground">Category</dt>
            <dd className="truncate text-right font-medium text-foreground">
              {titleCase(ticketCategory)}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <dt className="shrink-0 text-muted-foreground">Assignee</dt>
            <dd className="truncate text-right font-medium text-foreground" title={assigneeName}>
              {assigneeName}
            </dd>
          </div>
          {dueAt && (
            <div className="flex items-baseline justify-between gap-2">
              <dt className="shrink-0 text-muted-foreground">Due</dt>
              <dd className="truncate text-right font-medium text-foreground text-[11px]">
                {formatDate(dueAt)}
              </dd>
            </div>
          )}
          {callId && (
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/50">
              <dt className="shrink-0 text-muted-foreground">Linked Call</dt>
              <dd className="flex items-center gap-1 font-mono text-[11px] text-foreground">
                <span className="truncate max-w-[90px]" title={callId}>
                  {callId.length > 12 ? `${callId.slice(0, 6)}...${callId.slice(-4)}` : callId}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(callId);
                    notify("success", "Call ID copied");
                  }}
                  className="p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                  title="Copy Call ID"
                >
                  <Copy size={11} />
                </button>
              </dd>
            </div>
          )}
        </dl>
      </div>
    );
  };

  return (
    <PermissionGate permission="support.show_menu">
      <div className="flex h-full flex-col overflow-hidden bg-card text-foreground">
        <div className="border-b border-border px-3 py-2 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <form
              className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                resetPagination();
                void loadTickets();
              }}
            >
              <div className="relative min-w-0 flex-[1_1_100%] sm:min-w-[200px] sm:max-w-xs">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                />
                <input
                  className="h-11 w-full rounded-lg border border-border bg-card/60 pl-9 pr-4 text-[12px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-border transition-all sm:h-8"
                  placeholder="Search ticket, customer, phone, issue..."
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>

              <FilterDropdown
                value={category}
                onChange={(val) => {
                  setCategory(val);
                  resetPagination();
                }}
                options={categoryOptions}
                allLabel="All Categories"
              />

              <StatusFilterDropdown
                value={status}
                onChange={(value) => {
                  setStatus(value);
                  resetPagination();
                }}
                options={statusOptions}
              />

              <button
                type="button"
                onClick={() => void loadTickets()}
                className="inline-flex h-11 items-center gap-1.5 rounded-lg border border-border bg-card/60 px-3 text-[11px] font-bold text-muted-foreground shadow-xs transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground cursor-pointer sm:h-8"
              >
                <RefreshCw size={12} />
                Refresh
              </button>
            </form>
          </div>

          <div className="pb-1 pt-1 text-[12px] font-medium text-muted-foreground">
            {!loading && (
              <span>
                Showing <b>{startIdx}</b>–<b>{endIdx}</b> of{" "}
                <b>{nextCursor ? `${endIdx}+` : endIdx}</b>
              </span>
            )}
          </div>
        </div>
<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-hidden">
            <DataTable
              columns={columns}
              data={tickets}
              loading={loading}
              sortState={sortState}
              onSortChange={setSortState}
              clientSort
              rowKey={(row) => row.id}
              onRowClick={(row) => void openTicket(row)}
              emptyState={
                <div className="py-12 text-center text-sm font-semibold text-slate-400">
                  No support tickets found. AI-created tickets will appear here after
                  inbound support calls.
                </div>
              }
              rowActions={(row) => (
                <DataTableActionMenu
                  items={[
                    {
                      label: "View details",
                      icon: Headphones,
                      onClick: () => void openTicket(row),
                    },
                    can("support.tickets.delete") && {
                      label: "Delete ticket",
                      icon: Trash2,
                      danger: true,
                      onClick: () => requestDeleteTicket(row),
                    },
                  ]}
                />
              )}
            />
          </div>
          <Pagination
            page={page}
            totalPages={totalPages}
            pageSize={pageSize}
            onFirst={resetPagination}
            onPrev={() => setPage((prev) => Math.max(0, prev - 1))}
            onNext={() => {
              if (!nextCursor) return;
              setPageCursors((prev) => [...prev, nextCursor]);
              setPage((prev) => prev + 1);
            }}
            onPageSizeChange={(value) => {
              setPageSize(value);
              resetPagination();
            }}
          />
        </div>

        <WorkspacePanel
          isOpen={Boolean(selectedTicket)}
          onClose={() => {
            setSelectedTicket(null);
            setActiveSection(0);
            setMobileSummaryOpen(false);
          }}
          title={
            selectedTicket
              ? `${ticketNumber(selectedTicket)} - ${customerName(selectedTicket)}`
              : "Ticket details"
          }
          subtitle="Customer Support"
          description="Real AI-created complaint record, call evidence, status, and resolution workflow."
          widthClass="w-full max-w-[1200px] sm:w-[90vw]"
        >
          {selectedTicket ? (
            <div className="flex h-full flex-col bg-card text-foreground">
              <div className="flex flex-col gap-3 border-b border-border bg-muted/20 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={ticketStatus}
                    disabled={saving || !can("support.tickets.write")}
                    onChange={(event) => {
                      const nextStatus = event.target.value as Ticket["status"];
                      setTicketStatus(nextStatus);
                      void updateTicket({
                        status: nextStatus,
                        comment: `Status changed to ${nextStatus}`,
                      });
                    }}
                    className="h-9 rounded-lg border border-border bg-card/60 px-3 text-xs font-medium text-foreground shadow-xs outline-none focus:border-border"
                  >
                    {statusOptions.filter((option) => option.value && (
                      can("support.tickets.resolve") || !["resolved", "closed"].includes(option.value)
                    )).map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                  <input
                    type="datetime-local"
                    value={dueAt}
                    disabled={!can("support.tickets.write")}
                    onChange={(event) => setDueAt(event.target.value)}
                    className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-800 dark:text-slate-200 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                  />
                  {can("support.tickets.assign") ? (
                    <select
                      value={selectedTicket.assigneeUserId || ""}
                      disabled={saving}
                      onChange={(event) =>
                        void updateTicket({
                          assigneeUserId: event.target.value || null,
                          comment: event.target.value
                            ? "Ticket assigned"
                            : "Ticket unassigned",
                        })
                      }
                      className="h-9 max-w-[190px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 shadow-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    >
                      <option value="">Unassigned</option>
                      {members.map((member) => (
                        <option key={member.user.id} value={member.user.id}>
                          {member.user.name || member.user.email}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <button
                    type="button"
                    disabled={saving || !can("support.tickets.write")}
                    onClick={() =>
                      void updateTicket({
                        resolution,
                        subject: ticketSubject,
                        description: ticketDescription,
                        category: ticketCategory,
                        priority: ticketPriority,
                        comment: "Resolution details updated",
                      })
                    }
                    className="inline-flex h-9 items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-medium text-foreground dark:text-slate-200 shadow-xs hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
                <button
                  type="button"
                  disabled={
                    saving || !can("support.tickets.resolve") || !selectedTicket.contactId
                  }
                  onClick={() => void informCustomer()}
                  className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-medium text-white shadow-xs transition-all hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
                >
                  <PhoneForwarded size={14} />
                  Authorize AI Follow-up Call
                </button>
              </div>

              <div className="flex-1 overflow-auto p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="flex flex-col gap-6 lg:col-span-7">
                    <section className="rounded-xl border border-border bg-card p-5 shadow-xs">
                      <div className="flex items-center justify-between border-b border-border pb-3">
                        <div className="text-sm font-semibold text-foreground">
                          Complaint Details
                        </div>
                        {statusBadge(selectedTicket.status)}
                      </div>

                      <button
                        type="button"
                        aria-expanded={mobileSummaryOpen}
                        onClick={() => setMobileSummaryOpen((prev) => !prev)}
                        className="agent-pill-surface inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 focus-ring cursor-pointer"
                      >
                        <span>Summary</span>
                        {mobileSummaryOpen ? (
                          <ChevronUp size={14} className="text-muted-foreground" />
                        ) : (
                          <ChevronDown size={14} className="text-muted-foreground" />
                        )}
                      </button>
                      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-[12px]">
                        <div>
                          <span className="text-slate-400">Customer</span>
                          <div className="mt-0.5 font-bold text-slate-800">
                            {customerName(selectedTicket)}
                          </div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {customerPhone(selectedTicket)}
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-400">Priority</span>
                          {can("support.tickets.write") ? (
                            <select
                              value={ticketPriority}
                              onChange={(event) =>
                                setTicketPriority(
                                  event.target.value as Ticket["priority"],
                                )
                              }
                              className="mt-1 h-8 rounded-lg border border-border bg-input px-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/40"
                            >
                              {priorityOptions.map((option) => (
                                <option key={option.value} value={option.value}>{option.label.toUpperCase()}</option>
                              ))}
                            </select>
                          ) : (
                            <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200">
                              {selectedTicket.priority.toUpperCase()}
                            </div>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-400">Severity</span>
                          <div className="mt-0.5 font-bold text-foreground">{(selectedTicket.severity || "normal").toUpperCase()}</div>
                        </div>
                        <div>
                          <span className="text-slate-400">Category</span>
                          {can("support.tickets.write") ? (
                            <select
                              value={ticketCategory}
                              onChange={(event) => setTicketCategory(event.target.value)}
                              className="mt-1 h-8 rounded-lg border border-border bg-input px-2.5 text-xs font-semibold text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/40"
                            >
                              {categoryOptions.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div className="mt-0.5 font-bold text-slate-800 dark:text-slate-200">
                              {titleCase(selectedTicket.category)}
                            </div>
                          )}
                        </div>
                        <div>
                          <span className="text-slate-400">Linked Call</span>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-foreground dark:text-slate-300">
                            {selectedTicket.call?.providerCallId ||
                              selectedTicket.callId ||
                              "No linked call"}
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-400">Human follow-up</span>
                          <div className="mt-0.5 font-bold text-foreground">{titleCase(selectedTicket.followUpStatus || "not_required")}</div>
                        </div>
                      </div>
                      {selectedTicket.aiSummary ? (
                        <div className="mt-4 rounded-lg border border-border bg-muted/30 p-3">
                          <div className="text-[11px] font-bold uppercase text-muted-foreground">Complaint summary</div>
                          <p className="mt-1 text-sm leading-relaxed text-foreground">{selectedTicket.aiSummary}</p>
                        </div>
                      ) : null}
                      {selectedTicket.expectedResolution ? (
                        <div className="mt-3 rounded-lg border border-border bg-muted/30 p-3">
                          <div className="text-[11px] font-bold uppercase text-muted-foreground">Customer expected resolution</div>
                          <p className="mt-1 text-sm text-foreground">{selectedTicket.expectedResolution}</p>
                        </div>
                      ) : null}
                    </section>

                    <section className="rounded-xl border border-border bg-card p-5 shadow-xs">
                      <div className="text-sm font-semibold text-foreground">Human Follow-up Authorization</div>
                      <p className="mt-1 text-xs text-muted-foreground">The AI cannot authorize or promise human contact. Every entry below is created by an authorized dashboard user.</p>
                      <div className="mt-3 space-y-2">
                        {(selectedTicket.followUps || []).length ? (selectedTicket.followUps || []).map((followUp) => (
                          <div key={followUp.id} className="rounded-lg border border-border p-3 text-xs">
                            <div className="flex justify-between gap-3"><span className="font-semibold">{followUp.action}</span><span>{titleCase(followUp.status)}</span></div>
                            {followUp.notes ? <p className="mt-1 text-muted-foreground">{followUp.notes}</p> : null}
                            <p className="mt-1 text-muted-foreground">Authorized {formatDate(followUp.createdAt)}{followUp.scheduledAt ? ` · Scheduled ${formatDate(followUp.scheduledAt)}` : ""}</p>
                            {can("support.tickets.resolve") && !["completed", "cancelled"].includes(followUp.status) ? (
                              <div className="mt-2 flex gap-2">
                                <button type="button" disabled={saving} onClick={() => void setFollowUpState(followUp.id, "completed")} className="rounded border border-border px-2 py-1 font-medium">Complete</button>
                                <button type="button" disabled={saving} onClick={() => void setFollowUpState(followUp.id, "cancelled")} className="rounded border border-border px-2 py-1 font-medium">Cancel</button>
                              </div>
                            ) : null}
                          </div>
                        )) : <p className="text-xs text-muted-foreground">No human follow-up has been authorized.</p>}
                      </div>
                      {can("support.tickets.resolve") ? (
                        <div className="mt-4 grid gap-2 border-t border-border pt-4 sm:grid-cols-[1fr_220px_auto]">
                          <input value={followUpAction} onChange={(event) => setFollowUpAction(event.target.value)} placeholder="Authorized action, e.g. manager callback" className="h-9 rounded-lg border border-border bg-input px-3 text-xs" />
                          <input type="datetime-local" value={followUpScheduledAt} onChange={(event) => setFollowUpScheduledAt(event.target.value)} className="h-9 rounded-lg border border-border bg-input px-3 text-xs" />
                          <button type="button" disabled={saving || !followUpAction.trim()} onClick={() => void authorizeFollowUp()} className="h-9 rounded-lg bg-primary px-3 text-xs font-semibold text-white disabled:opacity-50">Authorize</button>
                        </div>
                      ) : null}
                    </section>

                    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs">
                      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          Resolution Notes
                        </div>
                        <span className="text-xs text-muted-foreground">
                          Used by AI if customer asks status later
                        </span>
                      </div>
                      <textarea
                        rows={4}
                        value={resolution}
                        onChange={(event) => setResolution(event.target.value)}
                        placeholder="Write exact resolution, reason, expected next step, refund/order/ticket update, and what the AI should tell the customer."
                        className="mt-3 min-h-[100px] w-full rounded-lg border border-border bg-input p-3.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition focus:border-border focus:ring-1 focus:ring-primary/40"
                      />
                    </section>

                    <nav aria-label="Ticket sections" className="flex flex-wrap gap-1.5">
                      {TICKET_SECTIONS.map((sec) => {
                        const isActive = activeSection === sec.id;
                        const Icon = sec.icon;
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            onClick={() => setActiveSection(sec.id)}
                            className={cx(
                              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-ring cursor-pointer",
                              isActive
                                ? "border-primary bg-primary/15 text-foreground font-semibold"
                                : "border-border/60 bg-transparent text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <span
                              className={cx(
                                "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[11px] font-semibold",
                                isActive
                                  ? "bg-primary !text-primary-foreground font-bold"
                                  : "bg-muted text-muted-foreground",
                              )}
                            >
                              <Icon size={12} />
                            </span>
                            <span>{sec.shortTitle}</span>
                          </button>
                        );
                      })}
                    </nav>

                    {mobileSummaryOpen && (
                      <div className="pt-1">
                        {renderTicketSummaryCard()}
                      </div>
                    )}
                  </div>

                  {/* Desktop Left Rail */}
                  <div className="hidden md:flex md:flex-1 md:flex-col md:justify-between md:gap-4 md:p-4">
                    <div className="space-y-3">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Ticket Sections
                        </span>
                        <span className="text-xs font-medium text-muted-foreground">
                          {activeSection + 1} / {TICKET_SECTIONS.length}
                        </span>
                      </div>

                      <nav aria-label="Ticket sections" className="space-y-1">
                        {TICKET_SECTIONS.map((sec) => {
                          const isActive = activeSection === sec.id;
                          const Icon = sec.icon;
                          return (
                            <button
                              key={sec.id}
                              type="button"
                              onClick={() => setActiveSection(sec.id)}
                              className={cx(
                                "group flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-ring cursor-pointer",
                                isActive
                                  ? "border-primary/45 bg-[hsl(var(--agent-card))] shadow-2xs"
                                  : "border-transparent hover:border-border/70 hover:bg-[hsl(var(--agent-card)/0.6)]",
                              )}
                            >
                              <div
                                className={cx(
                                  "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold transition-colors",
                                  isActive
                                    ? "bg-primary !text-primary-foreground font-bold shadow-2xs"
                                    : "bg-muted text-muted-foreground group-hover:text-foreground",
                                )}
                              >
                                <Icon size={14} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <span
                                  className={cx(
                                    "block truncate text-[13px] font-medium leading-tight",
                                    isActive
                                      ? "font-semibold text-foreground"
                                      : "text-muted-foreground group-hover:text-foreground",
                                  )}
                                >
                                  {sec.title}
                                </span>
                                {isActive && (
                                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed line-clamp-2">
                                    {sec.subtitle}
                                  </p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </nav>
                    </div>

                    {renderTicketSummaryCard()}
                  </div>
                </div>

                {/* Right Active Section Canvas */}
                <div className="agent-canvas-surface min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain p-4 pb-6 sm:p-6 sm:pb-8">
                  <div className="mx-auto w-full max-w-4xl space-y-5">
                    {/* Section Heading */}
                    <div className="space-y-1.5 pb-2 border-b border-border/60">
                      <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
                        {activeSectionMeta.title}
                      </h2>
                      <p className="text-[13px] leading-relaxed text-muted-foreground">
                        {activeSectionMeta.subtitle}
                      </p>
                    </div>

                    {/* SECTION 0: COMPLAINT & DETAILS */}
                    {activeSection === 0 && (
                      <div className="space-y-5 animate-in fade-in duration-150">
                        {/* Card 1: Issue Summary & Full Description */}
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs space-y-4">
                          <div className="flex items-center justify-between border-b border-border/80 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                                <FileText size={14} />
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-foreground">
                                  Complaint Details
                                </h3>
                                <p className="text-[11px] text-muted-foreground">
                                  Original customer issue reported during support call
                                </p>
                              </div>
                            </div>
                            {statusBadge(ticketStatus)}
                          </div>

                          <div className="space-y-3.5">
                            <div>
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                Subject / Issue Summary
                              </label>
                              {can("support.tickets.write") ? (
                                <input
                                  value={ticketSubject}
                                  onChange={(event) => setTicketSubject(event.target.value)}
                                  className="h-9.5 w-full rounded-lg border border-border bg-card/60 px-3 text-xs font-semibold text-foreground outline-none transition focus:border-border shadow-xs"
                                  maxLength={200}
                                  placeholder="Summary of the customer complaint"
                                />
                              ) : (
                                <div className="text-sm font-bold text-foreground">
                                  {selectedTicket.subject}
                                </div>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                                Full Complaint Description
                              </label>
                              {can("support.tickets.write") ? (
                                <textarea
                                  value={ticketDescription}
                                  onChange={(event) => setTicketDescription(event.target.value)}
                                  rows={5}
                                  className="min-h-[120px] w-full rounded-lg border border-border bg-card/60 p-3 text-xs leading-relaxed text-foreground outline-none transition focus:border-border shadow-xs resize-y"
                                  maxLength={10000}
                                  placeholder="Detailed transcript notes or customer statement"
                                />
                              ) : (
                                <p className="text-xs leading-relaxed text-muted-foreground whitespace-pre-wrap">
                                  {selectedTicket.description}
                                </p>
                              )}
                            </div>
                          </div>
                        </section>

                        {/* Card 2: 2x2 Classification & Telephony Metadata */}
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs space-y-4">
                          <div className="border-b border-border/80 pb-3">
                            <h3 className="text-sm font-semibold text-foreground">
                              Classification &amp; Telephony
                            </h3>
                            <p className="text-[11px] text-muted-foreground">
                              Customer caller identity, priority rating, ticket category, and call linking
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                            {/* Customer Box */}
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 flex flex-col justify-between">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <User size={12} className="text-primary" /> Customer
                              </span>
                              <div className="mt-2 font-bold text-foreground text-[13px] truncate" title={customerName(selectedTicket)}>
                                {customerName(selectedTicket)}
                              </div>
                              <div className="mt-0.5 flex items-center justify-between font-mono text-[11px] text-muted-foreground">
                                <span className="truncate">{customerPhone(selectedTicket)}</span>
                                {customerPhone(selectedTicket) !== "No phone captured" && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(customerPhone(selectedTicket));
                                      notify("success", "Customer phone copied");
                                    }}
                                    className="p-1 rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                                    title="Copy Phone"
                                  >
                                    <Copy size={11} />
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Priority Box */}
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 flex flex-col justify-between">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <AlertTriangle size={12} className="text-amber-400" /> Priority Level
                              </span>
                              {can("support.tickets.write") ? (
                                <div className="mt-2">
                                  <select
                                    value={ticketPriority}
                                    onChange={(event) =>
                                      setTicketPriority(
                                        event.target.value as Ticket["priority"],
                                      )
                                    }
                                    className="h-8.5 w-full rounded-md border border-border bg-card/80 px-2.5 text-xs font-bold uppercase tracking-wider text-foreground outline-none focus:border-border transition-colors cursor-pointer"
                                  >
                                    {priorityOptions.map((option) => (
                                      <option key={option.value} value={option.value}>{option.label.toUpperCase()}</option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <div className="mt-2">
                                  <span className={cx("inline-block rounded px-2 py-0.5 text-xs font-bold uppercase", priorityClass(ticketPriority))}>
                                    {selectedTicket.priority}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Category Box */}
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 flex flex-col justify-between">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <Layers size={12} className="text-indigo-400" /> Ticket Category
                              </span>
                              {can("support.tickets.write") ? (
                                <div className="mt-2">
                                  <select
                                    value={ticketCategory}
                                    onChange={(event) => setTicketCategory(event.target.value)}
                                    className="h-8.5 w-full rounded-md border border-border bg-card/80 px-2.5 text-xs font-semibold text-foreground outline-none focus:border-border transition-colors cursor-pointer"
                                  >
                                    {categoryOptions.map((option) => (
                                      <option key={option.value} value={option.value}>
                                        {option.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              ) : (
                                <div className="mt-2 font-semibold text-foreground text-xs">
                                  {titleCase(selectedTicket.category)}
                                </div>
                              )}
                            </div>

                            {/* Linked Call Box */}
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 flex flex-col justify-between">
                              <span className="text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <PhoneCall size={12} className="text-emerald-400" /> Linked Telephony Call
                              </span>
                              {(() => {
                                const callId =
                                  selectedTicket.call?.providerCallId ||
                                  selectedTicket.callId ||
                                  "No linked call";
                                return (
                                  <div className="mt-2 flex items-center justify-between gap-1.5">
                                    <span className="font-mono text-xs font-semibold text-foreground truncate" title={callId}>
                                      {callId.length > 20 ? `${callId.slice(0, 10)}...${callId.slice(-8)}` : callId}
                                    </span>
                                    {callId && callId !== "No linked call" ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          navigator.clipboard.writeText(callId);
                                          notify("success", "Call ID copied to clipboard");
                                        }}
                                        className="p-1 rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer shrink-0"
                                        title="Copy Call ID"
                                      >
                                        <Copy size={12} />
                                      </button>
                                    ) : null}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </section>
                      </div>
                    )}

                    {/* SECTION 1: SERVER CALL EVIDENCE */}
                    {activeSection === 1 && (
                      <div className="space-y-5 animate-in fade-in duration-150">
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs space-y-4">
                          <div className="flex items-center justify-between border-b border-border/80 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                                <Headphones size={14} />
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-foreground">
                                  Server Call Evidence
                                </h3>
                                <p className="text-[11px] text-muted-foreground">Telephony recording &amp; turn-by-turn dialogue</p>
                              </div>
                            </div>
                            <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400 border border-emerald-500/30">
                              SERVER SIDE
                            </span>
                          </div>

                          {/* Audio Player / Notice */}
                          <div>
                            {evidence.recordingUrl ? (
                              <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                                <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                                  Call Recording Playback
                                </span>
                                <audio
                                  className="w-full h-9"
                                  controls
                                  src={evidence.recordingUrl}
                                />
                              </div>
                            ) : (
                              <div className="flex items-center gap-2.5 rounded-lg border border-border/70 bg-muted/20 p-3.5 text-xs font-medium text-muted-foreground">
                                <VolumeX size={16} className="text-muted-foreground/60 shrink-0" />
                                <span>Call recording is not available for this ticket yet.</span>
                              </div>
                            )}
                          </div>

                          {/* Transcript Dialogue Flow */}
                          <div className="space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                Dialogue Transcript Flow
                              </span>
                              {evidence.transcript?.turns && (
                                <span className="text-xs text-muted-foreground font-medium">
                                  {evidence.transcript.turns.length} turn{evidence.transcript.turns.length === 1 ? "" : "s"}
                                </span>
                              )}
                            </div>

                            <div className="min-h-[280px] max-h-[520px] overflow-y-auto space-y-3 pr-1">
                              {evidence.loading ? (
                                <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
                                  <RefreshCw size={14} className="animate-spin text-primary" />
                                  <span>Loading transcript turns...</span>
                                </div>
                              ) : evidence.transcript?.turns?.length ? (
                                evidence.transcript.turns.map((turn, idx) => {
                                  const isCustomer =
                                    turn.speaker === "customer" || turn.role === "user";
                                  const text = turn.text || turn.content || "";
                                  const isNoise = text.trim() === "<noise>" || text.trim() === "[noise]";

                                  return (
                                    <div
                                      key={turn.id || idx}
                                      className={cx(
                                        "rounded-xl border p-3.5 text-xs transition-colors",
                                        isCustomer
                                          ? "border-border/80 bg-muted/30 text-foreground"
                                          : "border-primary/25 bg-primary/10 text-foreground",
                                      )}
                                    >
                                      <div className="mb-1.5 flex items-center justify-between font-bold">
                                        <div className="flex items-center gap-1.5">
                                          {isCustomer ? (
                                            <>
                                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-muted-foreground">
                                                <User size={11} />
                                              </span>
                                              <span className="text-foreground/90 text-[11.5px]">Customer</span>
                                            </>
                                          ) : (
                                            <>
                                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary/20 text-primary">
                                                <Bot size={11} />
                                              </span>
                                              <span className="text-primary text-[11.5px]">AI Voice Agent</span>
                                            </>
                                          )}
                                        </div>
                                        <span className="text-[10px] font-normal text-muted-foreground">
                                          {turn.createdAt ? formatDate(turn.createdAt) : ""}
                                        </span>
                                      </div>
                                      <div
                                        className={cx(
                                          "leading-relaxed text-[12px] pl-6.5",
                                          isNoise ? "italic text-muted-foreground/60" : "text-foreground",
                                        )}
                                      >
                                        {text}
                                      </div>
                                    </div>
                                  );
                                })
                              ) : (
                                <div className="rounded-lg border border-border/70 bg-muted/20 p-6 text-center text-xs text-muted-foreground italic">
                                  {evidence.error || "Transcript is not available yet."}
                                </div>
                              )}
                            </div>
                          </div>
                        </section>
                      </div>
                    )}

                    {/* SECTION 2: RESOLUTION & WORKFLOW */}
                    {activeSection === 2 && (
                      <div className="space-y-5 animate-in fade-in duration-150">
                        {/* Card 1: Workflow & SLA Controls */}
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs space-y-4">
                          <div className="flex items-center justify-between border-b border-border/80 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                                <CheckCircle2 size={14} />
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-foreground">
                                  Status &amp; SLA Routing
                                </h3>
                                <p className="text-[11px] text-muted-foreground">
                                  Ticket lifecycle stage, SLA deadline, and support team assignment
                                </p>
                              </div>
                            </div>
                            <span className="rounded-full bg-primary/10 border border-primary/25 px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                              SLA Controls
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
                            {/* Status Field */}
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 space-y-2">
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                Ticket Status
                              </label>
                              <select
                                value={ticketStatus}
                                disabled={saving || !can("support.tickets.write")}
                                onChange={(event) => {
                                  const nextStatus = event.target.value as Ticket["status"];
                                  setTicketStatus(nextStatus);
                                  void updateTicket({
                                    status: nextStatus,
                                    comment: `Status changed to ${nextStatus}`,
                                  });
                                }}
                                className="h-9 w-full rounded-lg border border-border bg-card/80 px-2.5 text-xs font-bold text-foreground shadow-xs outline-none focus:border-border transition-colors cursor-pointer"
                              >
                                {statusOptions.filter((option) => option.value && (
                                  can("support.tickets.resolve") || !["resolved", "closed"].includes(option.value)
                                )).map((option) => (
                                  <option key={option.value} value={option.value}>{option.label}</option>
                                ))}
                              </select>
                            </div>

                            {/* SLA Due Date Field */}
                            <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 space-y-2">
                              <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                <Calendar size={12} className="text-muted-foreground/75" />
                                Due Date / SLA Target
                              </label>
                              <input
                                type="datetime-local"
                                value={dueAt}
                                disabled={!can("support.tickets.write")}
                                onChange={(event) => setDueAt(event.target.value)}
                                className="h-9 w-full rounded-lg border border-border bg-card/80 px-2.5 text-xs font-medium text-foreground outline-none focus:border-border transition-colors shadow-xs cursor-pointer"
                              />
                            </div>

                            {/* Assignee Field */}
                            {can("support.tickets.assign") ? (
                              <div className="rounded-lg border border-border/70 bg-muted/20 p-3.5 space-y-2">
                                <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                                  <User size={12} className="text-muted-foreground/75" />
                                  Assigned Staff
                                </label>
                                <select
                                  value={selectedTicket.assigneeUserId || ""}
                                  disabled={saving}
                                  onChange={(event) =>
                                    void updateTicket({
                                      assigneeUserId: event.target.value || null,
                                      comment: event.target.value
                                        ? "Ticket assigned"
                                        : "Ticket unassigned",
                                    })
                                  }
                                  className="h-9 w-full rounded-lg border border-border bg-card/80 px-2.5 text-xs font-medium text-foreground shadow-xs outline-none focus:border-border transition-colors cursor-pointer"
                                >
                                  <option value="">Unassigned</option>
                                  {members.map((member) => (
                                    <option key={member.user.id} value={member.user.id}>
                                      {member.user.name || member.user.email}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ) : null}
                          </div>
                        </section>

                        {/* Card 2: AI Resolution Notes (Knowledge Memory) */}
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs space-y-4">
                          <div className="flex items-center justify-between border-b border-border/80 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                                <CheckCircle2 size={14} />
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-foreground">
                                  Resolution Notes
                                </h3>
                                <p className="text-[11px] text-muted-foreground">
                                  Used by AI agent if customer calls back asking for status
                                </p>
                              </div>
                            </div>
                            <span className="rounded-full bg-muted/40 border border-border/60 px-2.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              Knowledge Memory
                            </span>
                          </div>
                          <div>
                            <textarea
                              rows={4}
                              value={resolution}
                              onChange={(event) => setResolution(event.target.value)}
                              placeholder="Write exact resolution, reason, expected next step, refund/order/ticket update, and what the AI should tell the customer."
                              className="min-h-[110px] w-full rounded-lg border border-border bg-card/60 p-3 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/60 outline-none transition focus:border-border shadow-xs resize-y"
                            />
                          </div>
                        </section>

                        {/* Card 3: Outbound AI Call Trigger Action */}
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="flex items-start gap-3">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary">
                                <PhoneForwarded size={16} />
                              </div>
                              <div>
                                <h4 className="text-sm font-semibold text-foreground">
                                  Inform Customer via Outbound AI Call
                                </h4>
                                <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                                  Trigger an automated outbound voice call to <strong className="text-foreground">{customerName(selectedTicket)}</strong> ({customerPhone(selectedTicket)}) informing them of the ticket resolution.
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={
                                saving || !can("support.tickets.resolve") || !selectedTicket.contactId
                              }
                              onClick={() => void informCustomer()}
                              className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs transition-all hover:bg-primary/90 cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <PhoneForwarded size={14} />
                              <span>Inform User via AI Call</span>
                            </button>
                          </div>
                        </section>
                      </div>
                    )}

                    {/* SECTION 3: TICKET TIMELINE */}
                    {activeSection === 3 && (
                      <div className="space-y-5 animate-in fade-in duration-150">
                        <section className="agent-card-surface rounded-xl border p-5 shadow-2xs space-y-4">
                          <div className="flex items-center justify-between border-b border-border/80 pb-3">
                            <div className="flex items-center gap-2.5">
                              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-500/25 bg-indigo-500/10 text-indigo-400">
                                <Clock size={14} />
                              </div>
                              <div>
                                <h3 className="text-sm font-semibold text-foreground">
                                  Ticket Timeline &amp; Audit Log
                                </h3>
                                <p className="text-[11px] text-muted-foreground">
                                  Historical log of status updates, assignee changes, and agent actions
                                </p>
                              </div>
                            </div>
                            <span className="text-xs text-muted-foreground font-medium">
                              {(selectedTicket.events || []).length} event{(selectedTicket.events || []).length === 1 ? "" : "s"}
                            </span>
                          </div>

                          {(selectedTicket.events || []).length > 0 ? (
                            <div className="space-y-2.5">
                              {selectedTicket.events!.map((event) => (
                                <div
                                  key={event.id}
                                  className="rounded-lg border border-border/70 bg-muted/20 p-3.5 text-xs"
                                >
                                  <div className="flex items-center justify-between text-[11px]">
                                    <span className="font-bold uppercase tracking-wider text-primary">
                                      {titleCase(event.type)}
                                    </span>
                                    <span className="text-muted-foreground text-[10.5px]">
                                      {formatDate(event.createdAt)}
                                    </span>
                                  </div>
                                  <p className="mt-1.5 text-xs leading-relaxed text-foreground">
                                    {event.body}
                                  </p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="py-8 text-center text-xs text-muted-foreground italic">
                              No timeline events recorded yet.
                            </div>
                          )}
                        </section>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Bottom Action Bar */}
              <footer className="agent-footer-surface flex shrink-0 items-center justify-between border-t border-border px-4 py-3 sm:px-6">
                {/* Left: Quick info */}
                <div className="flex items-center gap-2.5">
                  <span className="text-xs font-medium text-muted-foreground">
                    Ticket <span className="font-mono font-bold text-foreground">{ticketNumber(selectedTicket)}</span>
                  </span>
                  <span className="text-muted-foreground/40 hidden sm:inline">·</span>
                  <span className="hidden sm:inline text-xs text-muted-foreground">
                    Customer <span className="font-semibold text-foreground">{customerName(selectedTicket)}</span>
                  </span>
                  <span className="text-muted-foreground/40 hidden md:inline">·</span>
                  <div className="hidden md:inline-flex">
                    {statusBadge(ticketStatus)}
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 sm:gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTicket(null);
                      setActiveSection(0);
                      setMobileSummaryOpen(false);
                    }}
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card/60 px-3.5 text-xs font-semibold text-muted-foreground hover:bg-muted/60 hover:text-foreground hover:border-border transition-colors shadow-xs cursor-pointer active:scale-95 sm:px-4"
                  >
                    <X size={14} />
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={saving || !can("support.tickets.write")}
                    onClick={() =>
                      void updateTicket({
                        resolution,
                        subject: ticketSubject,
                        description: ticketDescription,
                        category: ticketCategory,
                        priority: ticketPriority,
                        dueAt: dueAt ? new Date(dueAt).toISOString() : null,
                        status: ticketStatus,
                        comment: "Ticket details updated",
                      })
                    }
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-bold text-foreground hover:bg-muted hover:border-border transition-colors shadow-xs cursor-pointer active:scale-95 disabled:opacity-50 sm:px-4"
                  >
                    <Check size={14} className="text-emerald-400" />
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                  <button
                    type="button"
                    disabled={
                      saving || !can("support.tickets.resolve") || !selectedTicket.contactId
                    }
                    onClick={() => void informCustomer()}
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-xs transition-all hover:bg-primary/90 cursor-pointer active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:px-4"
                  >
                    <PhoneForwarded size={14} />
                    <span className="hidden sm:inline">Inform User via AI Call</span>
                    <span className="sm:hidden">AI Call</span>
                  </button>
                </div>
              </footer>
            </div>
          ) : null}
        </WorkspacePanel>

        <DeleteModal
          open={Boolean(deleteTarget)}
          row={deleteModalRow}
          deleting={deleting}
          error={deleteError}
          onConfirm={() => void deleteTicket()}
          onCancel={cancelDeleteTicket}
          title="Delete support ticket"
          itemName="support ticket"
          itemKey="key"
          warningText="This will permanently remove the ticket and its timeline. This action cannot be undone."
          showRaw={false}
        />

        <WorkspacePanel
          isOpen={newTicketOpen}
          onClose={() => {
            setNewTicketOpen(false);
            setNewTicketErrors({});
          }}
          title="Create Support Ticket"
          subtitle="Customer Support"
          description="Create a ticket for a customer issue that was not created automatically."
          widthClass="w-full sm:w-[92vw] max-w-[720px]"
        >
          <div className="sonrat-form agent-config-form flex h-full flex-col justify-between bg-card text-foreground">
            <div className="agent-canvas-surface flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
              {/* Card 1: Ticket Information */}
              <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                      Ticket Information
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Summary of the customer issue and detailed follow-up notes
                    </p>
                  </div>
                </div>

                {/* Subject Field */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="support-ticket-subject"
                    className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                  >
                    Subject <span className="font-bold text-primary">*</span>
                  </label>
                  <input
                    id="support-ticket-subject"
                    type="text"
                    value={newSubject}
                    onChange={(event) => {
                      setNewSubject(event.target.value);
                      if (newTicketErrors["subject"]) {
                        setNewTicketErrors((prev) => {
                          const copy = { ...prev };
                          delete copy["subject"];
                          return copy;
                        });
                      }
                    }}
                    className="w-full"
                    placeholder="Short summary of the issue"
                    maxLength={200}
                    aria-invalid={Boolean(newTicketErrors["subject"])}
                    aria-describedby={newTicketErrors["subject"] ? "support-subject-error" : undefined}
                  />
                  {newTicketErrors["subject"] && (
                    <p id="support-subject-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                      {newTicketErrors["subject"]}
                    </p>
                  )}
                </div>

                {/* Description Field */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="support-ticket-description"
                    className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                  >
                    Description <span className="font-bold text-primary">*</span>
                  </label>
                  <textarea
                    id="support-ticket-description"
                    value={newDescription}
                    onChange={(event) => {
                      setNewDescription(event.target.value);
                      if (newTicketErrors["description"]) {
                        setNewTicketErrors((prev) => {
                          const copy = { ...prev };
                          delete copy["description"];
                          return copy;
                        });
                      }
                    }}
                    className="min-h-[110px] w-full"
                    placeholder="Describe what the customer reported and the expected follow-up."
                    maxLength={10000}
                    aria-invalid={Boolean(newTicketErrors["description"])}
                    aria-describedby={newTicketErrors["description"] ? "support-desc-error" : undefined}
                  />
                  {newTicketErrors["description"] && (
                    <p id="support-desc-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                      {newTicketErrors["description"]}
                    </p>
                  )}
                </div>
              </section>

              {/* Card 2: Customer & Classification */}
              <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                    <Users className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                      Customer &amp; Classification
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Link a customer record, department category, and SLA urgency
                    </p>
                  </div>
                </div>

                {can("contacts.read") && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-ticket-customer"
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Customer
                    </label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                      <input
                        id="support-ticket-customer"
                        type="text"
                        value={customerSearch}
                        onChange={(event) => {
                          setCustomerSearch(event.target.value);
                          setNewContactId(null);
                        }}
                        className="agent-input-icon-left w-full !pl-9"
                        placeholder="Search by customer name or phone..."
                      />
                    </div>
                    {customerSearch.trim() && customerOptions.length > 0 && (
                      <div className="agent-choice-card mt-1.5 max-h-48 overflow-y-auto rounded-lg border border-border bg-card p-1 shadow-lg">
                        {customerOptions.map((contact) => (
                          <button
                            key={contact.id}
                            type="button"
                            onClick={() => {
                              setNewContactId(contact.id);
                              setCustomerSearch(`${contact.name} (${contact.rawPhone})`);
                            }}
                            className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs transition cursor-pointer ${
                              newContactId === contact.id
                                ? "agent-choice-selected font-medium text-primary"
                                : "text-foreground hover:bg-muted/60"
                            }`}
                          >
                            <span className="font-semibold text-foreground">{contact.name}</span>
                            <span className="font-mono text-[11px] text-muted-foreground">
                              {contact.normalizedPhone || contact.rawPhone}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-ticket-category"
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Category
                    </label>
                    <select
                      id="support-ticket-category"
                      value={newCategory}
                      onChange={(event) => setNewCategory(event.target.value)}
                      className="w-full cursor-pointer"
                    >
                      {categoryOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="support-ticket-priority"
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Priority
                    </label>
                    <select
                      id="support-ticket-priority"
                      value={newPriority}
                      onChange={(event) =>
                        setNewPriority(event.target.value as Ticket["priority"])
                      }
                      className="w-full cursor-pointer"
                    >
                      {priorityOptions.map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>
            </div>

            <div className="agent-footer-surface flex items-center justify-end gap-3 border-t px-6 py-3.5">
              <button
                type="button"
                onClick={() => {
                  setNewTicketOpen(false);
                  setNewTicketErrors({});
                }}
                className="h-9 rounded-lg border border-border px-4 text-xs font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void createTicket()}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {saving ? (
                  <>
                    <div className="mr-2 h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                    Creating…
                  </>
                ) : (
                  "Create Ticket"
                )}
              </button>
            </div>
          </div>
        </WorkspacePanel>
      </div>
    </PermissionGate>
  );
}
