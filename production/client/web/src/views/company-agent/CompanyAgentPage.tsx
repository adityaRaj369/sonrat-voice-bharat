"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  Bookmark,
  Check,
  CheckCheck,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Sparkles,
  CreditCard,
  MessageCircle,
  Clock,
  Copy,
  ChevronDown,
  DollarSign,
  EllipsisVertical,
  ExternalLink,
  Eye,
  Headphones,
  Image as ImageIcon,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  TrendingUp,
  User,
  Phone,
  PhoneCall,
  Navigation,
  Send,
  MapPin,
  Mic,
  Upload,
  Loader2,
  X,
} from "lucide-react";
import DataTable, {
  type DataTableColumn,
  type DataTableSortState,
} from "@/components/common/DataTable";
import HoverCard from "@/components/common/HoverCard";
import Pagination from "@/components/common/Pagination";
import WorkspacePanel from "@/components/common/workspacepanel/WorkspacePanel";
import PermissionGate from "@/components/security/PermissionGate";
import StatusPill from "@/components/ui/StatusPill";
import { WhatsAppIcon } from "@/components/ui/WhatsAppIcon";
import FilterDropdown from "@/components/ui/FilterDropdown";
import StatusFilterDropdown, {
  type StatusFilterOption,
} from "@/components/ui/StatusFilterDropdown";
import { useToast } from "@/components/ui";
import { useWorkspaceNav } from "@/components/workspace/WorkspaceNav";
import { useWorkspaceState } from "@/hooks/workspace/useWorkspaceState";
import { useDataReady } from "@/context/DataReadyContext";
import { useAuth } from "@/hooks/use-auth";
import { formatDate } from "@/lib/utils";
import { agentsApi } from "@/services/api/agents";
import { useAppDispatch } from "@/store/hooks";
import { cacheEntities } from "@/store/slices/dataCacheSlice";
import { callsApi, type CallTranscriptResponse } from "@/services/api/calls";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  whatsappApi,
  type WhatsAppConversation,
  type WhatsAppConnection,
} from "@/services/api/whatsapp";
import { friendlyApiError } from "@/services/api/http";
import {
  companyAgentApi,
  type CompanyOrder,
  type CompanyProduct,
} from "@/services/api/company-agent";
import {
  FilterToolbar,
  FilterToolbarTabs,
  FilterToolbarTabButton,
  FilterToolbarSearch,
  FilterToolbarSelect,
  FilterToolbarRefresh,
  FilterToolbarSummary,
} from "@/components/common/FilterToolbar";
import type { Agent } from "@/lib/types";
import cx from "@/utils/cx";

export type OrderItem = {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number;
  imageUrl?: string;
  productId?: string | null;
};

export type VoiceOrder = {
  id: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  items: OrderItem[];
  totalAmount: number;
  status: "pending" | "confirmed" | "preparing" | "prepared" | "processing" | "out_for_delivery" | "delivered" | "cancelled";
  callReference: string;
  callDuration: string;
  paymentMethod: "Cash on Delivery" | "UPI / Payment Link" | "Net Banking";
  conversationTranscript: Array<{
    speaker: "Customer" | "AI Company Agent" | string;
    text: string;
    time: string;
  }>;
  createdAt: string;
};

export type Product = {
  id: string;
  agentId?: string | null;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  imageUrl: string;
  description: string;
  isActive: boolean;
};

const ORDER_STATUS_OPTIONS: StatusFilterOption[] = [
  {
    value: "",
    label: "All Status",
    description: "Show all orders",
    dotClass: "bg-slate-400",
    textClass: "text-foreground",
  },
  {
    value: "pending",
    label: "Pending",
    description: "Awaiting confirmation",
    dotClass: "bg-amber-500",
    textClass: "text-amber-400",
  },
  {
    value: "confirmed",
    label: "Confirmed",
    description: "Order confirmed via call",
    dotClass: "bg-emerald-500",
    textClass: "text-emerald-400",
  },
  {
    value: "preparing",
    label: "Preparing",
    description: "Order is being prepared",
    dotClass: "bg-cyan-500",
    textClass: "text-cyan-400",
  },
  {
    value: "prepared",
    label: "Prepared",
    description: "Order is ready",
    dotClass: "bg-indigo-500",
    textClass: "text-indigo-400",
  },
  {
    value: "processing",
    label: "Processing",
    description: "Fulfillment in progress",
    dotClass: "bg-sky-500",
    textClass: "text-sky-400",
  },
  {
    value: "out_for_delivery",
    label: "Out for delivery",
    description: "Order is on its way",
    dotClass: "bg-violet-500",
    textClass: "text-violet-400",
  },
  {
    value: "delivered",
    label: "Delivered",
    description: "Completed & dispatched",
    dotClass: "bg-purple-500",
    textClass: "text-purple-400",
  },
  {
    value: "cancelled",
    label: "Cancelled",
    description: "Order cancelled",
    dotClass: "bg-rose-500",
    textClass: "text-rose-400",
  },
];

function apiOrderStatusToUi(status: CompanyOrder["status"]): VoiceOrder["status"] {
  return status === "cart" ? "pending" : status;
}

function uiOrderStatusToApi(status: VoiceOrder["status"]): CompanyOrder["status"] {
  return status === "pending" ? "cart" : status;
}

function orderNumber(order: Pick<CompanyOrder, "id">) {
  const rawId = order.id.replace(/^ord[-_]?/i, "");
  return `ORD-${rawId.slice(0, 8).toUpperCase()}`;
}

function formatDuration(seconds?: number | null) {
  if (!seconds || seconds <= 0) return "0m 00s";
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}m ${String(rest).padStart(2, "0")}s`;
}

function formatRelativeTime(dateStr?: string | null): string {
  if (!dateStr) return "";
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    if (diffMs < 0) return "just now";
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 1) return "just now";
    if (diffMin < 60) return `${diffMin} min ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays <= 7) return `${diffDays}d ago`;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

function formatOrderTime(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "—";
  }
}

function productFromApi(product: CompanyProduct): Product {
  return {
    id: product.id,
    agentId: product.agentId,
    sku: product.sku,
    name: product.name,
    category: product.category || "General",
    price: product.priceMinor / 100,
    stock: product.stock,
    imageUrl: product.imageUrl || "",
    description: product.description || "",
    isActive: product.isActive,
  };
}

function orderFromApi(order: CompanyOrder): VoiceOrder {
  return {
    id: order.id,
    orderNumber: orderNumber(order),
    customerName: order.customerName || "Unknown customer",
    customerPhone:
      order.customerPhone ||
      order.contact?.normalizedPhone ||
      order.contact?.rawPhone ||
      "",
    deliveryAddress: order.deliveryAddress || "Address not captured yet",
    items: order.items.map((item) => ({
      id: item.id,
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.unitMinor / 100,
      imageUrl: (item as any).imageUrl || (item as any).product?.imageUrl,
      productId: item.productId,
    })),
    totalAmount: order.totalMinor / 100,
    status: apiOrderStatusToUi(order.status),
    callReference: order.callId || "No linked call",
    callDuration: formatDuration(order.call?.durationSeconds),
    paymentMethod:
      order.paymentMethod === "UPI / Payment Link" ||
      order.paymentMethod === "Net Banking"
        ? order.paymentMethod
        : "Cash on Delivery",
    conversationTranscript:
      Array.isArray((order as any).conversationTranscript) && (order as any).conversationTranscript.length > 0
        ? (order as any).conversationTranscript
        : [
            {
              speaker: "AI Company Agent",
              text: order.notes || "No saved voice transcript for this order yet.",
              time: new Date(order.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              }),
            },
          ],
    createdAt: order.createdAt,
  };
}

const DEMO_PRODUCT_IMAGES: Record<string, string> = {
  margherita: "https://images.unsplash.com/photo-1604382355076-af4b0eb60143?w=600&auto=format&fit=crop&q=80",
  "double cheese": "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=600&auto=format&fit=crop&q=80",
  pepperoni: "https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=600&auto=format&fit=crop&q=80",
  farmhouse: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80",
  paneer: "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=600&auto=format&fit=crop&q=80",
  mexican: "https://images.unsplash.com/photo-1593560708920-61dd98c46a4e?w=600&auto=format&fit=crop&q=80",
  truffle: "https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?w=600&auto=format&fit=crop&q=80",
  choco: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80",
  lava: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80",
  cake: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80",
  "butter chicken": "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=600&auto=format&fit=crop&q=80",
  bbq: "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=600&auto=format&fit=crop&q=80",
  pizza: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80",
};

function resolveProductImage(
  item: { name?: string; sku?: string; imageUrl?: string; productId?: string | null },
  productsList?: Product[]
): string | undefined {
  if (item.imageUrl) return item.imageUrl;
  if (productsList && productsList.length > 0) {
    const match = productsList.find(
      (p) =>
        (item.productId && p.id === item.productId) ||
        (item.sku && p.sku.toLowerCase() === item.sku.toLowerCase()) ||
        (item.name && p.name.toLowerCase() === item.name.toLowerCase()) ||
        (item.name && p.name.toLowerCase().includes(item.name.toLowerCase()))
    );
    if (match?.imageUrl) return match.imageUrl;
  }
  const lower = (item.name || "").toLowerCase();
  for (const [key, url] of Object.entries(DEMO_PRODUCT_IMAGES)) {
    if (lower.includes(key)) return url;
  }
  return undefined;
}

interface ProductImageUploadProps {
  idPrefix: string;
  imageUrl: string;
  onImageUrlChange: (url: string) => void;
  imageFile: File | null;
  onImageFileChange: (file: File | null) => void;
  helperText?: string;
}

/* eslint-disable @next/next/no-img-element */
function ProductImageUpload({
  idPrefix,
  imageUrl,
  onImageUrlChange,
  imageFile,
  onImageFileChange,
  helperText,
}: ProductImageUploadProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (imageFile) {
      const url = URL.createObjectURL(imageFile);
      setPreviewUrl(url);
      setImageError(false);
      return () => {
        URL.revokeObjectURL(url);
      };
    }
    setPreviewUrl(null);
    setImageError(false);
  }, [imageFile]);

  useEffect(() => {
    if (!imageFile) {
      setImageError(false);
    }
  }, [imageUrl, imageFile]);

  const activePreviewSrc = previewUrl || (imageUrl?.trim() ? imageUrl.trim() : null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    onImageFileChange(file);
  };

  const handleRemoveFile = () => {
    onImageFileChange(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      onImageFileChange(file);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <label
          htmlFor={`${idPrefix}-image-url`}
          className="block text-[13px] font-medium text-foreground mb-1.5"
        >
          Image URL (Optional for WhatsApp Media Integration)
        </label>
        <input
          id={`${idPrefix}-image-url`}
          value={imageUrl}
          onChange={(e) => onImageUrlChange(e.target.value)}
          placeholder="https://images.example.com/product.jpg"
          className="w-full"
        />
      </div>

      <div className="relative flex items-center justify-center py-0.5">
        <div className="w-full border-t border-border/60" />
        <span className="absolute bg-card px-2.5 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
          Or Upload Image File
        </span>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />

      {activePreviewSrc ? (
        <div className="relative flex items-center gap-3.5 rounded-xl border border-border/80 bg-background/70 p-3 shadow-inner">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/30">
            {!imageError ? (
              <img
                src={activePreviewSrc}
                alt="Product preview"
                className="h-full w-full object-cover"
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center p-1 text-center text-muted-foreground">
                <ImageIcon className="h-6 w-6 opacity-40 mb-1" />
                <span className="text-[9px] leading-tight">Preview error</span>
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5">
              {imageFile ? (
                <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 border border-emerald-500/30">
                  <CheckCircle2 className="h-3 w-3" />
                  Image Uploaded
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary border border-primary/30">
                  <ExternalLink className="h-3 w-3" />
                  URL Preview
                </span>
              )}
            </div>

            <p className="truncate text-xs font-medium text-foreground">
              {imageFile ? imageFile.name : imageUrl}
            </p>

            <p className="text-[11px] text-muted-foreground">
              {imageFile
                ? `${(imageFile.size / 1024).toFixed(1)} KB · Ready to save`
                : "Active WhatsApp catalog preview"}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 text-xs font-medium text-foreground hover:bg-muted transition cursor-pointer"
              title="Select different image"
            >
              <Upload className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Change</span>
            </button>

            {imageFile ? (
              <button
                type="button"
                onClick={handleRemoveFile}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground hover:border-destructive/40 hover:bg-destructive/15 hover:text-destructive transition cursor-pointer"
                title="Remove uploaded image"
                aria-label="Remove uploaded image"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onImageUrlChange("")}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground hover:border-destructive/40 hover:bg-destructive/15 hover:text-destructive transition cursor-pointer"
                title="Clear URL"
                aria-label="Clear URL"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`group flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition cursor-pointer ${
            isDragging
              ? "border-primary bg-primary/10"
              : "border-border/70 bg-background/50 hover:border-primary/50 hover:bg-muted/20"
          }`}
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary transition group-hover:scale-110 group-hover:bg-primary/20">
            <Upload className="h-4 w-4" />
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-medium text-foreground">
              <span className="text-primary font-semibold underline underline-offset-2">
                Click to choose image
              </span>{" "}
              or drag & drop
            </p>
            <p className="text-[11px] text-muted-foreground">
              JPEG, PNG, or WebP up to 10 MB
            </p>
          </div>
        </div>
      )}

      {helperText && (
        <p className="text-xs text-muted-foreground">{helperText}</p>
      )}
    </div>
  );
}


function playNewOrderChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.5);
  } catch {}
}

export default function CompanyAgentPage() {
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const { can } = useAuth();
  const { markPageReady } = useDataReady();

  useEffect(() => {
    const onAddProduct = () => setIsAddProductOpen(true);
    window.addEventListener("sonrat-open-add-product", onAddProduct);
    return () => window.removeEventListener("sonrat-open-add-product", onAddProduct);
  }, []);
  const workspace = useWorkspaceState();
  const { path, navigate } = useWorkspaceNav();
  const notify = useCallback(
    (type: "success" | "error" | "info", msg: string) =>
      toast({
        title: msg,
        variant:
          type === "error" ? "destructive" : type === "success" ? "success" : "default",
      }),
    [toast],
  );

  const isProductsView = path === "/company-agent/products";
  const canProductWrite = can("company_agent.products.write");
  const canOrderWrite = can("company_agent.orders.write");

  const [orders, setOrders] = useState<VoiceOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [apiOrders, setApiOrders] = useState<Record<string, CompanyOrder>>({});
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [querySearch, setQuerySearch] = useState("");
  const [queryStatus, setQueryStatus] = useState("");
  const [queryCategory, setQueryCategory] = useState("");
  const [queryStockFilter, setQueryStockFilter] = useState<"" | "in_stock" | "low_stock" | "out_of_stock" | "with_image">("");
  const [queryDayFilter, setQueryDayFilter] = useState("");
  const [customDate, setCustomDate] = useState("");
  const datePickerInputRef = useRef<HTMLInputElement | null>(null);
  const [page, setPage] = useState(0);

  // Real-time new order detection & popup notification
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const initialLoadDoneRef = useRef(false);
  const [newOrderIds, setNewOrderIds] = useState<Set<string>>(new Set());
  const [updatingOrderIds, setUpdatingOrderIds] = useState<Set<string>>(new Set());
  const [latestNewOrderPopup, setLatestNewOrderPopup] = useState<VoiceOrder | null>(null);
  const [pageSize, setPageSize] = useState(20);
  const [sortState, setSortState] = useState<DataTableSortState>(null);
  const [isAcceptingOrders, setIsAcceptingOrders] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("sonrat_order_accepting");
      if (saved !== null) return saved === "true";
    }
    return true;
  });

  useEffect(() => {
    if (!latestNewOrderPopup) return;
    const timer = window.setTimeout(() => {
      setLatestNewOrderPopup(null);
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [latestNewOrderPopup]);

  const handleToggleAcceptingOrders = useCallback(() => {
    setIsAcceptingOrders((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("sonrat_order_accepting", String(next));
      }
      notify(
        next ? "success" : "info",
        next
          ? "Order acceptance is now ON (AI Agent taking orders)"
          : "Order acceptance is now OFF (Incoming orders paused)",
      );
      return next;
    });
  }, [notify]);

  const [selectedOrder, setSelectedOrder] = useState<VoiceOrder | null>(null);
  const [activeHubTab, setActiveHubTab] = useState<"whatsapp" | "transcript">("whatsapp");
  const [chatInput, setChatInput] = useState("");
  const [isCallingCustomer, setIsCallingCustomer] = useState(false);
  const [isEditingHeaderCustomer, setIsEditingHeaderCustomer] = useState(false);
  const [headerCustomerName, setHeaderCustomerName] = useState("");
  const [headerCustomerPhone, setHeaderCustomerPhone] = useState("");
  const [focusPhoneOnEdit, setFocusPhoneOnEdit] = useState(false);
  const headerPhoneInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [localWhatsAppMessages, setLocalWhatsAppMessages] = useState<
    Array<{
      id: string;
      orderNumber?: string;
      phone: string;
      direction: "INBOUND" | "OUTBOUND";
      body: string;
      status: "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED";
      createdAt: string;
    }>
  >([]);

  const queryClient = useQueryClient();

  // Active Meta WhatsApp Connection for organization
  const waConnectionQuery = useQuery({
    queryKey: ["whatsapp", "connection"],
    queryFn: whatsappApi.connection,
    retry: false,
    staleTime: 60000,
  });
  const activeWaConnection = waConnectionQuery.data?.connection ?? null;
  const isMetaConnected = Boolean(
    activeWaConnection?.hasCredentials &&
    activeWaConnection?.status === "CONNECTED"
  );
  const metaDisplayNumber =
    activeWaConnection?.displayPhoneNumber ||
    activeWaConnection?.phoneNumberId ||
    "";

  // Query Meta Approved Templates (same as WhatsApp settings page)
  const waTemplatesQuery = useQuery({
    queryKey: ["whatsapp", "templates"],
    queryFn: whatsappApi.templates,
    retry: false,
    enabled: isMetaConnected,
    staleTime: 60000,
  });
  const approvedTemplates = useMemo(
    () => (waTemplatesQuery.data?.items ?? []).filter((t) => t.status === "APPROVED"),
    [waTemplatesQuery.data?.items]
  );

  // Direct 1-Click Send Presets for rapid WhatsApp dispatch via Meta API
  const directSendPresets = useMemo(
    () => [
      {
        id: "req_pin",
        label: "Request Location Pin",
        icon: Navigation,
        text: (order: VoiceOrder) =>
          `Hi ${order.customerName}, please share your Google Maps live delivery location pin on WhatsApp for order ${order.orderNumber}.`,
      },
      {
        id: "req_address",
        label: "Confirm Delivery Address",
        icon: MapPin,
        text: (order: VoiceOrder) =>
          `Hi ${order.customerName}, could you please confirm your complete street, house number, and landmark for delivery of order ${order.orderNumber}?`,
      },
      {
        id: "order_summary",
        label: "Send Order Summary",
        icon: Package,
        text: (order: VoiceOrder) =>
          `Hi ${order.customerName}, your order ${order.orderNumber} for ${order.items.map((i) => `${i.name} (x${i.quantity})`).join(", ")} totaling ₹${order.totalAmount.toLocaleString("en-IN")} is confirmed and in preparation!`,
      },
      {
        id: "cod_confirm",
        label: "COD Confirmation",
        icon: CheckCircle2,
        text: (order: VoiceOrder) =>
          `Hi ${order.customerName}, your cash on delivery amount for order ${order.orderNumber} is ₹${order.totalAmount.toLocaleString("en-IN")}. Please keep exact cash ready upon delivery.`,
      },
    ],
    []
  );

  // Normalized phone number for selected order
  const rawOrderPhone = selectedOrder?.customerPhone || "";
  const cleanOrderPhone = useMemo(() => rawOrderPhone.replace(/\D/g, ""), [rawOrderPhone]);
  const formattedOrderPhone = useMemo(() => {
    if (!cleanOrderPhone) return "";
    return cleanOrderPhone.length === 10 ? `91${cleanOrderPhone}` : cleanOrderPhone;
  }, [cleanOrderPhone]);

  // Query real WhatsApp conversation from Meta API for this customer phone
  const waConversationQuery = useQuery({
    queryKey: ["whatsapp", "order-conversation", cleanOrderPhone],
    queryFn: async () => {
      if (!cleanOrderPhone || cleanOrderPhone.length < 8) return null;
      try {
        const res = await whatsappApi.conversations({ search: cleanOrderPhone, limit: 1 });
        const digits = cleanOrderPhone.slice(-10);
        return res.items?.find((conversation) => conversation.customerPhone.replace(/\D/g, "").endsWith(digits)) ?? null;
      } catch (err) {
        console.warn("Failed to query WhatsApp conversation:", err);
        return null;
      }
    },
    enabled: Boolean(selectedOrder && cleanOrderPhone && cleanOrderPhone.length >= 8),
    refetchInterval: selectedOrder ? 4000 : false,
  });

  useEffect(() => {
    if (selectedOrder) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [
    selectedOrder,
    localWhatsAppMessages.length,
    waConversationQuery.data?.messages?.length,
  ]);

  const handleSendTemplate = useCallback(
    async (templateName: string) => {
      if (!selectedOrder || !cleanOrderPhone) return;
      const tempId = `local-wa-tpl-${Date.now()}`;
      const newMsg = {
        id: tempId,
        orderNumber: selectedOrder.orderNumber,
        phone: cleanOrderPhone,
        direction: "OUTBOUND" as const,
        body: `Template · ${templateName}`,
        status: "QUEUED" as const,
        createdAt: new Date().toISOString(),
      };
      setLocalWhatsAppMessages((prev) => [...prev, newMsg]);

      try {
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const validOrderId = uuidRegex.test(selectedOrder.id) ? selectedOrder.id : undefined;

        const result = await whatsappApi.send({
          phone: formattedOrderPhone,
          templateName,
          type: "template",
          orderId: validOrderId,
          metadata: {
            source: "company_agent_order_drawer",
            orderNumber: selectedOrder.orderNumber,
          },
        });
        setLocalWhatsAppMessages((prev) => prev.map((message) => message.id === tempId ? { ...message, id: result.id, status: result.status as "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED" } : message));
        notify("success", `Template "${templateName}" queued for Meta delivery`);
        void queryClient.invalidateQueries({ queryKey: ["whatsapp", "order-conversation", cleanOrderPhone] });
        void queryClient.invalidateQueries({ queryKey: ["whatsapp", "inbox"] });
      } catch (err: any) {
        setLocalWhatsAppMessages((prev) => prev.map((message) => message.id === tempId ? { ...message, status: "FAILED" } : message));
        notify("error", friendlyApiError(err));
      }
    },
    [selectedOrder, cleanOrderPhone, formattedOrderPhone, notify, queryClient]
  );

  // Meta API WhatsApp message send mutation
  const sendWhatsAppMutation = useMutation({
    mutationFn: async (textToSend: string) => {
      if (!selectedOrder) throw new Error("No order selected");
      if (!formattedOrderPhone) throw new Error("Customer phone number is missing");
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const validOrderId = uuidRegex.test(selectedOrder.id) ? selectedOrder.id : undefined;

      return whatsappApi.send({
        phone: formattedOrderPhone,
        body: textToSend,
        type: "text",
        orderId: validOrderId,
        metadata: {
          source: "company_agent_order_drawer",
          orderNumber: selectedOrder.orderNumber,
        },
      });
    },
    onSuccess: () => {
      notify("success", `WhatsApp message queued for ${selectedOrder?.customerPhone}`);
      void queryClient.invalidateQueries({ queryKey: ["whatsapp", "order-conversation", cleanOrderPhone] });
      void queryClient.invalidateQueries({ queryKey: ["whatsapp", "inbox"] });
    },
    onError: (error: any) => {
      notify("error", friendlyApiError(error));
    },
  });

  const handleSendWhatsAppMessage = useCallback(
    async (textOverride?: string) => {
      const text = (textOverride || chatInput).trim();
      if (!text || !selectedOrder) return;

      if (!cleanOrderPhone || cleanOrderPhone.length < 8) {
        notify("error", "Customer phone number is missing. Please add phone number below to send WhatsApp messages.");
        return;
      }

      const tempId = `local-wa-${Date.now()}`;
      const newMsg = {
        id: tempId,
        orderNumber: selectedOrder.orderNumber,
        phone: cleanOrderPhone,
        direction: "OUTBOUND" as const,
        body: text,
        status: "QUEUED" as const,
        createdAt: new Date().toISOString(),
      };

      setLocalWhatsAppMessages((prev) => [...prev, newMsg]);
      setChatInput("");

      try {
        const result = await sendWhatsAppMutation.mutateAsync(text);
        setLocalWhatsAppMessages((prev) => prev.map((message) => message.id === tempId ? { ...message, id: result.id, status: result.status as "QUEUED" | "SENT" | "DELIVERED" | "READ" | "FAILED" } : message));
      } catch {
        setLocalWhatsAppMessages((prev) => prev.map((message) => message.id === tempId ? { ...message, status: "FAILED" } : message));
      }
    },
    [chatInput, selectedOrder, cleanOrderPhone, sendWhatsAppMutation, notify]
  );

  const handleTriggerAiCall = useCallback(
    (customInstruction?: string) => {
      if (!selectedOrder) return;
      setIsCallingCustomer(true);

      const instruction =
        customInstruction ||
        "Call customer to verify and update delivery address and confirm order items.";

      setTimeout(() => {
        setIsCallingCustomer(false);
        const tempId = `local-call-${Date.now()}`;
        const newCallTurn = {
          id: tempId,
          speaker: "AI Voice Agent (Ava - Outbound)",
          text: `Outbound AI call placed to ${selectedOrder.customerPhone}. Directive: "${instruction}"`,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };

        setSelectedOrder((prev) =>
          prev
            ? {
                ...prev,
                conversationTranscript: [
                  ...(prev.conversationTranscript || []),
                  newCallTurn,
                ],
              }
            : null
        );

        notify(
          "success",
          `AI Voice Agent Ava is calling ${selectedOrder.customerPhone} to verify order details.`
        );
      }, 700);
    },
    [selectedOrder, notify]
  );

  useEffect(() => {
    setIsEditingHeaderCustomer(false);
    setHeaderCustomerName("");
    setHeaderCustomerPhone("");
    setFocusPhoneOnEdit(false);
  }, [selectedOrder?.id]);

  useEffect(() => {
    if (isEditingHeaderCustomer && focusPhoneOnEdit) {
      headerPhoneInputRef.current?.focus();
    }
  }, [isEditingHeaderCustomer, focusPhoneOnEdit]);

  const handleStartEditHeaderCustomer = useCallback(
    (focusPhone = false) => {
      if (!selectedOrder) return;
      setHeaderCustomerName(
        selectedOrder.customerName === "Unknown customer" ? "" : (selectedOrder.customerName || "")
      );
      setHeaderCustomerPhone(
        selectedOrder.customerPhone === "Unknown phone" ? "" : (selectedOrder.customerPhone || "")
      );
      setFocusPhoneOnEdit(focusPhone);
      setIsEditingHeaderCustomer(true);
    },
    [selectedOrder]
  );

  const handleSaveHeaderCustomer = useCallback(async () => {
    if (!selectedOrder) return;
    const rawName = headerCustomerName.trim();
    const rawPhone = headerCustomerPhone.trim();
    const cleanPhone = rawPhone.replace(/\D/g, "");

    const newName =
      rawName ||
      (selectedOrder.customerName && selectedOrder.customerName !== "Unknown customer"
        ? selectedOrder.customerName
        : "Unknown customer");
    const newPhone = cleanPhone.length >= 10 ? cleanPhone : rawPhone || selectedOrder.customerPhone || "";

    setSelectedOrder((prev) => (prev ? { ...prev, customerName: newName, customerPhone: newPhone } : null));
    setOrders((prev) =>
      prev.map((o) => (o.id === selectedOrder.id ? { ...o, customerName: newName, customerPhone: newPhone } : o))
    );
    setIsEditingHeaderCustomer(false);
    notify("success", "Customer name and phone updated");

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (uuidRegex.test(selectedOrder.id)) {
      try {
        await companyAgentApi.updateOrder(selectedOrder.id, {
          customerName: newName,
          customerPhone: newPhone,
        });
      } catch (err) {
        console.error("Failed to update customer info:", err);
      }
    }
  }, [selectedOrder, headerCustomerName, headerCustomerPhone, notify]);
  const [selectedOrderEvidence, setSelectedOrderEvidence] = useState<{
    loading: boolean;
    transcript?: CallTranscriptResponse;
    recordingUrl?: string | null;
    error?: string | null;
  }>({ loading: false, recordingUrl: null });
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingProductImageFile, setEditingProductImageFile] = useState<File | null>(null);
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [addProductErrors, setAddProductErrors] = useState<Record<string, string>>({});
  const [editProductErrors, setEditProductErrors] = useState<Record<string, string>>({});

  // New product form
  const [newProduct, setNewProduct] = useState({
    sku: "",
    name: "",
    category: "General",
    price: 0,
    stock: 10,
    description: "",
    imageUrl: "",
    imageFile: null as File | null,
  });

  // Bookmarking support with live synchronization
  const [bookmarkedRows, setBookmarkedRows] = useState<any[]>(() =>
    (Array.isArray(workspace?.bookmarks) ? workspace.bookmarks : [])
      .filter(
        (b) =>
          b?.serviceKey === "company-agent" ||
          b?.serviceKey === "orders" ||
          b?.serviceKey === "products",
      )
      .map((b) => {
        const payload = b?.payload && typeof b.payload === "object" ? b.payload : {};
        return {
          ...payload,
          id: (payload as any)?.id || b?.id || b?._id,
          _bookmarkId: b?.id || b?._id,
          bookmarkedAt: b?.savedAt,
        };
      }),
  );

  useEffect(() => {
    const list = Array.isArray(workspace?.bookmarks) ? workspace.bookmarks : [];
    setBookmarkedRows(
      list
        .filter(
          (b) =>
            b?.serviceKey === "company-agent" ||
            b?.serviceKey === "orders" ||
            b?.serviceKey === "products",
        )
        .map((b) => {
          const payload = b?.payload && typeof b.payload === "object" ? b.payload : {};
          return {
            ...payload,
            id: (payload as any)?.id || b?.id || b?._id,
            _bookmarkId: b?.id || b?._id,
            bookmarkedAt: b?.savedAt,
          };
        }),
    );
  }, [workspace?.bookmarks]);

  const isBookmarked = useCallback(
    (id: string) => bookmarkedRows.some((b) => b?.id === id || b?._bookmarkId === id),
    [bookmarkedRows],
  );

  const handleToggleBookmark = useCallback(
    async (item: { id: string; label: string }) => {
      const existing = bookmarkedRows.find(
        (b) => b?.id === item.id || b?._bookmarkId === item.id,
      );
      if (existing) {
        const idToRemove = existing._bookmarkId || existing.id || item.id;
        setBookmarkedRows((prev) =>
          prev.filter((b) => b.id !== item.id && b._bookmarkId !== idToRemove),
        );
        try {
          await workspace.removeBookmark?.(idToRemove);
          notify("info", "Bookmark removed");
        } catch {
          setBookmarkedRows((prev) => [existing, ...prev]);
        }
        return;
      }
      const optimistic = {
        id: item.id,
        key: item.label,
        name: item.label,
        _bookmarkId: item.id,
        bookmarkedAt: new Date().toISOString(),
      };
      setBookmarkedRows((prev) => [optimistic, ...prev]);
      try {
        await workspace.addBookmark?.({
          serviceKey: isProductsView ? "products" : "company-agent",
          route: isProductsView ? "/company-agent/products" : "/company-agent",
          label: item.label,
          payload: { id: item.id, name: item.label },
        });
        notify("success", "Bookmark saved");
      } catch {
        setBookmarkedRows((prev) =>
          prev.filter(
            (b) => b.id !== item.id && b._bookmarkId !== optimistic._bookmarkId,
          ),
        );
      }
    },
    [bookmarkedRows, isProductsView, notify, workspace],
  );

  // Kebab actions menu state
  const [openRowMenu, setOpenRowMenu] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(
    null,
  );

  useEffect(() => {
    if (!openRowMenu) return undefined;
    const closeMenu = () => setOpenRowMenu(null);
    const handlePointerDownAway = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest?.('[data-company-actions-menu="true"]') ||
        target?.closest?.('[data-company-actions-trigger="true"]')
      ) {
        return;
      }
      closeMenu();
    };
    window.addEventListener("pointerdown", handlePointerDownAway);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDownAway);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [openRowMenu]);

  // HoverCard preview state
  const [hoverCard, setHoverCard] = useState<{
    title?: string | null;
    subtitle?: string | null;
    rect: DOMRect;
    content: React.ReactNode;
  } | null>(null);
  const [hoverPinned, setHoverPinned] = useState(false);
  const hoverCloseTimer = useRef<number | null>(null);

  const closeHoverSoon = useCallback(() => {
    if (hoverPinned) return;
    if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
    hoverCloseTimer.current = window.setTimeout(() => setHoverCard(null), 300);
  }, [hoverPinned]);

  const keepHoverOpen = useCallback(() => {
    if (hoverCloseTimer.current) window.clearTimeout(hoverCloseTimer.current);
  }, []);

  // Load agents list once on mount
  useEffect(() => {
    let active = true;
    agentsApi.list({ limit: 100 })
      .then((res) => {
        if (active && res?.items) {
          setAgents(res.items);
          dispatch(cacheEntities({ collection: "agents", items: res.items }));
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [dispatch]);

  const loadCompanyAgentData = useCallback(async (isBackground = false) => {
    // Only show full-table skeleton if we do not have data in memory yet
    const hasData = isProductsView ? products.length > 0 : orders.length > 0;
    if (!isBackground && !hasData) setLoading(true);
    try {
      if (isProductsView) {
        const productsResponse = await companyAgentApi.listProducts({
          limit: 100,
          search: querySearch.trim() || undefined,
          agentId: selectedAgentId || undefined,
          activeOnly: false,
        });
        setProducts(productsResponse.items.map(productFromApi));
        dispatch(cacheEntities({ collection: "company-products", items: productsResponse.items }));
      } else {
        const ordersPromise = companyAgentApi.listOrders({
          limit: 100,
          search: querySearch.trim() || undefined,
          status: queryStatus ? uiOrderStatusToApi(queryStatus as VoiceOrder["status"]) : undefined,
          agentId: selectedAgentId || undefined,
        });
        const productsPromise = products.length === 0
          ? companyAgentApi.listProducts({ limit: 100, activeOnly: false }).catch(() => null)
          : null;

        const [ordersResponse, maybeProducts] = await Promise.all([
          ordersPromise,
          productsPromise,
        ]);

        if (maybeProducts?.items) {
          setProducts(maybeProducts.items.map(productFromApi));
          dispatch(cacheEntities({ collection: "company-products", items: maybeProducts.items }));
        }

        const mappedUiOrders = ordersResponse.items.map(orderFromApi);

        if (!initialLoadDoneRef.current) {
          knownOrderIdsRef.current = new Set(ordersResponse.items.map((o) => o.id));
          initialLoadDoneRef.current = true;
        } else {
          // Detect brand new incoming orders without page refresh
          const newlyArrived = mappedUiOrders.filter((o) => !knownOrderIdsRef.current.has(o.id));
          if (newlyArrived.length > 0) {
            newlyArrived.forEach((o) => knownOrderIdsRef.current.add(o.id));
            const newIds = newlyArrived.map((o) => o.id);
            setNewOrderIds((prev) => new Set([...prev, ...newIds]));
            if (newlyArrived[0]) setLatestNewOrderPopup(newlyArrived[0]);
            playNewOrderChime();
            setPage(0); // Jump to page 0 to see the new order immediately

            window.setTimeout(() => {
              setNewOrderIds((prev) => {
                const next = new Set(prev);
                newIds.forEach((id) => next.delete(id));
                return next;
              });
            }, 7000);
          }
        }

        setApiOrders(
          Object.fromEntries(ordersResponse.items.map((order) => [order.id, order])),
        );
        setOrders(mappedUiOrders);
        dispatch(cacheEntities({ collection: "company-orders", items: ordersResponse.items }));
      }
      if (!isBackground) {
        setPage(0);
      }
    } catch (error) {
      if (!isBackground) {
        notify(
          "error",
          error instanceof Error ? error.message : "Could not load company agent data",
        );
      }
    } finally {
      if (!isBackground) setLoading(false);
      markPageReady();
    }
  }, [dispatch, isProductsView, markPageReady, notify, querySearch, queryStatus, selectedAgentId]);

  useEffect(() => {
    void loadCompanyAgentData(false);
  }, [loadCompanyAgentData]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      void loadCompanyAgentData(true);
    }, 3500);
    return () => window.clearInterval(interval);
  }, [loadCompanyAgentData]);

  // Filtered dataset with Search, Status, and Day/Date filter
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const q = querySearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(q) ||
        o.items.some((i) => i.name.toLowerCase().includes(q));
      const matchesStatus = !queryStatus || o.status === queryStatus;

      // Filter by Day / Date
      let matchesDay = true;
      if (queryDayFilter) {
        try {
          const orderDate = new Date(o.createdAt);
          const now = new Date();
          const todayStr = now.toDateString();
          const yesterday = new Date(now.getTime() - 86400 * 1000);

          if (queryDayFilter === "today") {
            matchesDay = orderDate.toDateString() === todayStr;
          } else if (queryDayFilter === "yesterday") {
            matchesDay = orderDate.toDateString() === yesterday.toDateString();
          } else if (queryDayFilter === "last7") {
            matchesDay = now.getTime() - orderDate.getTime() <= 7 * 86400 * 1000;
          } else if (queryDayFilter === "last30") {
            matchesDay = now.getTime() - orderDate.getTime() <= 30 * 86400 * 1000;
          } else if (queryDayFilter === "custom") {
            if (customDate) {
              const orderDateIso = orderDate.toISOString().slice(0, 10);
              matchesDay = orderDateIso === customDate;
            }
          } else {
            // Specific YYYY-MM-DD key from orderDaysOptions
            const orderDateIso = orderDate.toISOString().slice(0, 10);
            matchesDay = orderDateIso === queryDayFilter;
          }
        } catch {
          matchesDay = true;
        }
      }

      return matchesSearch && matchesStatus && matchesDay;
    });
  }, [orders, querySearch, queryStatus, queryDayFilter, customDate]);

  const productCategories = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set).sort();
  }, [products]);

  // Distinct days extracted dynamically from orders for easy 1-click filtering
  const orderDaysOptions = useMemo(() => {
    const dayMap = new Map<string, { label: string; count: number }>();
    orders.forEach((o) => {
      try {
        const d = new Date(o.createdAt);
        if (!isNaN(d.getTime())) {
          const key = d.toISOString().slice(0, 10);
          const label = d.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          });
          const existing = dayMap.get(key);
          if (existing) {
            existing.count++;
          } else {
            dayMap.set(key, { label, count: 1 });
          }
        }
      } catch {}
    });

    const sortedKeys = Array.from(dayMap.keys()).sort((a, b) => b.localeCompare(a));

    const options: Array<{ value: string; label: string }> = [
      { value: "today", label: "Today" },
      { value: "yesterday", label: "Yesterday" },
      { value: "last7", label: "Last 7 Days" },
      { value: "last30", label: "Last 30 Days" },
    ];

    if (customDate) {
      options.unshift({
        value: "custom",
        label: `Date: ${customDate}`,
      });
    }

    sortedKeys.forEach((key) => {
      const item = dayMap.get(key);
      if (item) {
        options.push({
          value: key,
          label: `${item.label} (${item.count})`,
        });
      }
    });

    options.push({
      value: "custom",
      label: "Pick Custom Date...",
    });

    return options;
  }, [orders, customDate]);

  const orderStats = useMemo(() => {
    let pending = 0;
    let processing = 0;
    let confirmed = 0;
    let delivered = 0;
    orders.forEach((o) => {
      if (o.status === "pending") pending++;
      else if (o.status === "processing") processing++;
      else if (o.status === "confirmed") confirmed++;
      else if (o.status === "delivered") delivered++;
    });
    return { pending, processing, confirmed, delivered, total: orders.length };
  }, [orders]);

  const productStats = useMemo(() => {
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    let withImage = 0;

    products.forEach((p) => {
      if (!p.isActive || p.stock === 0) {
        outOfStock++;
      } else if (p.stock <= 5) {
        lowStock++;
      } else {
        inStock++;
      }
      if (p.imageUrl && p.imageUrl.trim()) {
        withImage++;
      }
    });

    return {
      total: products.length,
      inStock,
      lowStock,
      outOfStock,
      withImage,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = querySearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      const matchesCategory = !queryCategory || p.category === queryCategory;

      let matchesStock = true;
      if (queryStockFilter === "in_stock") {
        matchesStock = p.isActive && p.stock > 5;
      } else if (queryStockFilter === "low_stock") {
        matchesStock = p.isActive && p.stock > 0 && p.stock <= 5;
      } else if (queryStockFilter === "out_of_stock") {
        matchesStock = !p.isActive || p.stock === 0;
      } else if (queryStockFilter === "with_image") {
        matchesStock = Boolean(p.imageUrl && p.imageUrl.trim());
      }

      return matchesSearch && matchesCategory && matchesStock;
    });
  }, [products, queryCategory, querySearch, queryStockFilter]);

  const currentCount = isProductsView ? filteredProducts.length : filteredOrders.length;
  const totalPages = Math.max(1, Math.ceil(currentCount / pageSize));
  const startIdx = currentCount === 0 ? 0 : page * pageSize + 1;
  const endIdx = Math.min((page + 1) * pageSize, currentCount);

  const pagedOrders = useMemo(() => {
    const start = page * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, page, pageSize]);

  const pagedProducts = useMemo(() => {
    const start = page * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, page, pageSize]);

  const updateOrderFromApi = useCallback((order: CompanyOrder) => {
    const mapped = orderFromApi(order);
    setApiOrders((prev) => ({ ...prev, [order.id]: order }));
    setOrders((prev) => prev.map((item) => (item.id === mapped.id ? mapped : item)));
    setSelectedOrder((prev) => (prev?.id === mapped.id ? mapped : prev));
    return mapped;
  }, []);

  useEffect(() => {
    if (
      !selectedOrder?.callReference ||
      selectedOrder.callReference === "No linked call"
    ) {
      setSelectedOrderEvidence({ loading: false, recordingUrl: null });
      return;
    }
    let cancelled = false;
    setSelectedOrderEvidence({ loading: true, recordingUrl: null });
    void Promise.allSettled([
      callsApi.transcript(selectedOrder.callReference),
      callsApi.recording(selectedOrder.callReference),
    ]).then(([transcriptResult, recordingResult]) => {
      if (cancelled) return;
      setSelectedOrderEvidence({
        loading: false,
        transcript:
          transcriptResult.status === "fulfilled" ? transcriptResult.value : undefined,
        recordingUrl:
          recordingResult.status === "fulfilled"
            ? recordingResult.value.streamPath
            : null,
        error:
          transcriptResult.status === "rejected" && recordingResult.status === "rejected"
            ? "Call evidence is not available for this order yet."
            : null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [selectedOrder?.callReference]);

  const handleUpdateOrderStatus = useCallback(
    async (orderId: string, status: VoiceOrder["status"]) => {
      const prevOrder = orders.find((o) => o.id === orderId);
      const prevStatus = prevOrder?.status;

      // Optimistic update: instantly reflect new status in state & drawer
      setUpdatingOrderIds((prev) => new Set([...prev, orderId]));
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status } : o))
      );
      setSelectedOrder((prev) =>
        prev && prev.id === orderId ? { ...prev, status } : prev
      );

      try {
        const saved = await companyAgentApi.updateOrder(orderId, {
          status: uiOrderStatusToApi(status),
        });
        updateOrderFromApi(saved);
        if (saved.whatsappNotification && "queued" in saved.whatsappNotification) {
          notify("success", `Order updated to ${status.toUpperCase()} and WhatsApp notification queued`);
        } else if (saved.whatsappNotification && "skipped" in saved.whatsappNotification) {
          notify("error", `Order updated, but WhatsApp was not sent: ${saved.whatsappNotification.reason}`);
        } else {
          notify("success", `Order updated to ${status.toUpperCase()}`);
        }
        void queryClient.invalidateQueries({ queryKey: ["whatsapp", "order-conversation"] });
        void queryClient.invalidateQueries({ queryKey: ["whatsapp", "inbox"] });
      } catch (error) {
        // Rollback optimistic update on error
        if (prevStatus) {
          setOrders((prev) =>
            prev.map((o) => (o.id === orderId ? { ...o, status: prevStatus } : o))
          );
          setSelectedOrder((prev) =>
            prev && prev.id === orderId ? { ...prev, status: prevStatus } : prev
          );
        }
        notify(
          "error",
          error instanceof Error ? error.message : "Could not update order",
        );
      } finally {
        setUpdatingOrderIds((prev) => {
          const next = new Set(prev);
          next.delete(orderId);
          return next;
        });
      }
    },
    [notify, orders, queryClient, updateOrderFromApi],
  );

  const handleDeleteOrder = useCallback(
    async (orderId: string) => {
      const order = orders.find((item) => item.id === orderId);
      if (!order || !window.confirm(`Delete ${order.orderNumber}? This cannot be undone.`)) return;
      try {
        await companyAgentApi.removeOrder(orderId);
        setOrders((prev) => prev.filter((item) => item.id !== orderId));
        setApiOrders((prev) => {
          const next = { ...prev };
          delete next[orderId];
          return next;
        });
        setSelectedOrder((prev) => (prev?.id === orderId ? null : prev));
        setOpenRowMenu(null);
        notify("success", `${order.orderNumber} deleted`);
      } catch (error) {
        notify("error", error instanceof Error ? error.message : "Could not delete order");
      }
    },
    [notify, orders],
  );

  const handleDeleteProduct = useCallback(
    async (productId: string) => {
      const product = products.find((item) => item.id === productId);
      if (!product || !window.confirm(`Delete ${product.name}? This cannot be undone.`)) return;
      try {
        await companyAgentApi.removeProduct(productId);
        setProducts((prev) => prev.filter((item) => item.id !== productId));
        setOpenRowMenu(null);
        notify("success", `Product "${product.name}" deleted`);
      } catch (error) {
        notify("error", error instanceof Error ? error.message : "Could not delete product");
      }
    },
    [notify, products],
  );

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!newProduct.name.trim()) {
      nextErrors["name"] = "Product / Property name is required.";
    }
    if (!newProduct.sku.trim()) {
      nextErrors["sku"] = "SKU code is required.";
    }
    if (newProduct.price === undefined || newProduct.price === null || isNaN(Number(newProduct.price)) || Number(newProduct.price) < 0) {
      nextErrors["price"] = "Valid price is required.";
    }
    if (newProduct.stock === undefined || newProduct.stock === null || isNaN(Number(newProduct.stock)) || Number(newProduct.stock) < 0) {
      nextErrors["stock"] = "Valid stock quantity is required.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setAddProductErrors(nextErrors);
      requestAnimationFrame(() => {
        const firstInvalid = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        if (firstInvalid) {
          firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" });
          firstInvalid.focus();
        }
      });
      return;
    }

    setAddProductErrors({});
    try {
      const created = await companyAgentApi.createProduct({
        sku: newProduct.sku.trim(),
        name: newProduct.name.trim(),
        category: newProduct.category,
        agentId: selectedAgentId || null,
        priceMinor: Math.round(Number(newProduct.price) * 100),
        stock: Number(newProduct.stock),
        description: newProduct.description?.trim() || null,
        imageUrl: newProduct.imageUrl?.trim() || null,
        currency: "INR",
        isActive: true,
      });
      const saved = newProduct.imageFile
        ? await companyAgentApi.uploadProductImage(created.id, newProduct.imageFile)
        : created;
      setProducts((prev) => [productFromApi(saved), ...prev]);
      setIsAddProductOpen(false);
      setAddProductErrors({});
      setNewProduct({
        sku: "",
        name: "",
        category: "General",
        price: 0,
        stock: 10,
        description: "",
        imageUrl: "",
        imageFile: null,
      });
      notify("success", "Product added to catalog for voice agent");
    } catch (error) {
      notify(
        "error",
        error instanceof Error ? error.message : "Could not create product",
      );
    }
  };

  const renderOrderHoverContent = useCallback((row: VoiceOrder) => {
    const isConfirmed = row.status === "confirmed" || row.status === "delivered";
    const isProcessing = row.status === "processing";
    const isPending = row.status === "pending";

    const formattedDate = row.createdAt
      ? new Date(row.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }).toUpperCase()
      : "RECENT";
    const formattedTime = row.createdAt
      ? new Date(row.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";

    const hasAddress = row.deliveryAddress && row.deliveryAddress !== "Address not captured yet";
    const hasPhone = row.customerPhone && row.customerPhone !== "Unknown phone";

    return (
      <div className="w-full p-5 text-foreground space-y-3.5 select-none overflow-hidden">
        {/* Top Pills Row (Mobbin style clean vibrant tags) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-violet-600 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white shadow-xs">
              Voice Order
            </span>
            {isConfirmed ? (
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
                {row.status === "delivered" ? "Delivered" : "Confirmed"}
              </span>
            ) : isProcessing ? (
              <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300 ring-1 ring-sky-500/30">
                In Progress
              </span>
            ) : isPending ? (
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300 ring-1 ring-amber-500/30">
                Pending
              </span>
            ) : (
              <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-rose-300 ring-1 ring-rose-500/30">
                Cancelled
              </span>
            )}
          </div>

          {/* Muted Date & Time */}
          <span className="text-[11px] font-semibold uppercase tracking-wider text-white/40">
            {formattedDate}{formattedTime ? `, ${formattedTime}` : ""}
          </span>
        </div>

        {/* Big Clean Headline (Mobbin typography hierarchy) */}
        <div>
          <h3 className="text-[17px] font-semibold text-white/95 tracking-tight leading-snug">
            {row.orderNumber}
          </h3>
          <p className="mt-0.5 text-xs text-white/55 font-normal truncate">
            {row.customerName}
            {hasPhone && <span className="text-white/40 font-mono"> · {row.customerPhone}</span>}
          </p>
        </div>

        {/* Clean Items Preview (No borders, pure spacing and opacity) */}
        <div className="space-y-2.5 pt-0.5">
          {row.items.map((item, idx) => {
            const resolvedImage = resolveProductImage(item, products);
            return (
              <div
                key={`${item.id || item.sku}-${idx}`}
                className="flex items-center gap-3"
              >
                <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/5">
                  {resolvedImage ? (
                    <img
                      src={resolvedImage}
                      alt={item.name}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-white/30">
                      <ShoppingBag size={15} />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white/90">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-white/40 mt-0.5">
                    {item.quantity} × ₹{item.unitPrice.toLocaleString("en-IN")}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-xs font-semibold text-white/90 tabular-nums">
                    ₹{(item.unitPrice * item.quantity).toLocaleString("en-IN")}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Minimal Details (Pure text hierarchy with opacity, soft divider) */}
        <div className="space-y-2 border-t border-white/[0.06] pt-3 text-xs">
          <div className="flex items-start justify-between gap-3">
            <span className="text-white/40 text-[11px] shrink-0">Delivery</span>
            <span className={`text-[11px] text-right truncate max-w-[210px] ${hasAddress ? "text-white/80 font-medium" : "text-white/35 italic"}`}>
              {row.deliveryAddress}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-white/40 text-[11px] shrink-0">Payment</span>
            <span className="text-[11px] text-white/80 font-medium">
              {row.paymentMethod}
            </span>
          </div>

          {row.callDuration && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-white/40 text-[11px] shrink-0">Voice Call</span>
              <span className="text-[11px] text-emerald-400 font-medium">
                {row.callDuration} · Verified
              </span>
            </div>
          )}
        </div>

        {/* Footer: Total & Borderless Action Button */}
        <div className="border-t border-white/[0.06] pt-3 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-white/40 font-normal">Total Amount</span>
            <span className="text-[16px] font-semibold text-white/95 tabular-nums tracking-tight">
              ₹{row.totalAmount.toLocaleString("en-IN")}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setHoverCard(null);
              setSelectedOrder(row);
            }}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold py-2.5 px-4 transition-colors cursor-pointer border-0 active:scale-[0.99]"
          >
            <span>Open full order details</span>
            <ArrowRight size={13} className="text-white/60" />
          </button>
        </div>
      </div>
    );
  }, [products]);

  // DataTable column definitions for Voice Orders matching restaurant POS layout
  const orderColumns: DataTableColumn<VoiceOrder>[] = useMemo(
    () => [
      {
        key: "status",
        label: "Status",
        width: "110px",
        sticky: true,
        stickyLeft: "0px",
        renderCell: (row) => {
          const isPending = row.status === "pending";
          const isProcessing = row.status === "processing";
          const isConfirmed = row.status === "confirmed";
          const isDelivered = row.status === "delivered";

          if (isPending) {
            return (
              <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-300 ring-1 ring-inset ring-amber-500/20 px-2.5 text-[11px] font-medium leading-none whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                <span>New</span>
              </span>
            );
          }
          if (isProcessing) {
            return (
              <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-sky-500/30 bg-sky-500/10 text-sky-300 ring-1 ring-inset ring-sky-500/20 px-2.5 text-[11px] font-medium leading-none whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                <span>Preparing</span>
              </span>
            );
          }
          if (isConfirmed) {
            return (
              <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 ring-1 ring-inset ring-emerald-500/20 px-2.5 text-[11px] font-medium leading-none whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <span>Accepted</span>
              </span>
            );
          }
          if (isDelivered) {
            return (
              <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 text-purple-300 ring-1 ring-inset ring-purple-500/20 px-2.5 text-[11px] font-medium leading-none whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
                <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                <span>Ready</span>
              </span>
            );
          }
          return (
            <span className="inline-flex h-6 min-w-[76px] items-center justify-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-300 ring-1 ring-inset ring-rose-500/20 px-2.5 text-[11px] font-medium leading-none whitespace-nowrap shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
              <span>Needs review</span>
            </span>
          );
        },
      },
      {
        key: "orderNumber",
        label: "Order",
        mobilePrimary: true,
        width: "135px",
        sortable: true,
        sticky: true,
        stickyLeft: "110px",
        renderCell: (row) => (
          <div
            className="flex items-center gap-2 py-0.5"
            onMouseEnter={(e) => {
              keepHoverOpen();
              const rect = e.currentTarget.getBoundingClientRect();
              setHoverPinned(false);
              setHoverCard({
                rect,
                content: renderOrderHoverContent(row),
              });
            }}
            onMouseLeave={closeHoverSoon}
          >
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                handleToggleBookmark({
                  id: row.id,
                  label: `${row.orderNumber} — ${row.customerName}`,
                });
              }}
              className={`shrink-0 text-muted-foreground hover:text-foreground ${
                isBookmarked(row.id) ? "text-foreground" : ""
              } relative group/bookmark cursor-pointer`}
              title={isBookmarked(row.id) ? "Bookmarked" : "Bookmark order"}
            >
              <Bookmark
                size={13}
                className={isBookmarked(row.id) ? "fill-foreground text-foreground" : ""}
              />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  className="text-[12.5px] font-semibold text-foreground/95 hover:text-emerald-400 transition-colors cursor-pointer text-left truncate"
                  onClick={(e) => {
                    e.preventDefault();
                    setSelectedOrder(row);
                  }}
                >
                  #{row.orderNumber.replace(/^ORD-/, "")}
                </button>
                {newOrderIds.has(row.id) && (
                  <span className="animate-new-badge inline-flex items-center gap-0.5 rounded-full bg-emerald-500 px-1 py-0.2 text-[9px] font-bold uppercase tracking-wider text-black shadow-xs">
                    <Sparkles size={7} />
                    <span>NEW</span>
                  </span>
                )}
              </div>
              <div
                className="text-[11px] text-muted-foreground/70 font-normal truncate"
                title={formatDate(row.createdAt)}
              >
                {formatRelativeTime(row.createdAt)}
              </div>
            </div>
          </div>
        ),
      },
      {
        key: "customerName",
        label: "Customer",
        width: "160px",
        sortable: true,
        renderCell: (row) => (
          <div
            className="min-w-0 py-0.5 cursor-pointer"
            onClick={() => setSelectedOrder(row)}
            onMouseEnter={(e) => {
              keepHoverOpen();
              const rect = e.currentTarget.getBoundingClientRect();
              setHoverPinned(false);
              setHoverCard({
                rect,
                content: renderOrderHoverContent(row),
              });
            }}
            onMouseLeave={closeHoverSoon}
          >
            <div
              className={cx(
                "text-[12.5px] font-medium truncate text-left",
                row.customerName.toLowerCase().includes("unknown")
                  ? "text-muted-foreground/60 italic"
                  : "text-foreground/90",
              )}
            >
              {row.customerName}
            </div>
            <div
              className={cx(
                "text-[11px] truncate font-normal tracking-tight text-left",
                row.customerPhone.toLowerCase().includes("unknown")
                  ? "text-muted-foreground/50 italic"
                  : "text-muted-foreground/70",
              )}
              title={row.deliveryAddress || row.customerPhone}
            >
              {row.customerPhone}
            </div>
          </div>
        ),
      },
      {
        key: "type",
        label: "Type",
        width: "95px",
        renderCell: (row) => {
          const isDelivery = Boolean(
            row.deliveryAddress && !row.deliveryAddress.toLowerCase().includes("not captured"),
          );
          const orderType = isDelivery ? "Delivery" : "Pickup";
          return (
            <span className="text-[12px] font-medium text-foreground/85 whitespace-nowrap">
              {orderType}
            </span>
          );
        },
      },
      {
        key: "items",
        label: "Items",
        width: "225px",
        renderCell: (row) => {
          const hasItems = row.items && row.items.length > 0;
          const itemsSummary = hasItems
            ? row.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")
            : "No items recorded";
          return (
            <span
              className={cx(
                "text-[12px] truncate block max-w-[220px] cursor-pointer transition-colors",
                hasItems
                  ? "font-normal text-muted-foreground/85 hover:text-foreground"
                  : "italic text-muted-foreground/45 select-none"
              )}
              onMouseEnter={(e) => {
                if (!hasItems) return;
                keepHoverOpen();
                const rect = e.currentTarget.getBoundingClientRect();
                setHoverPinned(false);
                setHoverCard({
                  rect,
                  content: renderOrderHoverContent(row),
                });
              }}
              onMouseLeave={closeHoverSoon}
              title={hasItems ? itemsSummary : undefined}
              onClick={() => setSelectedOrder(row)}
            >
              {itemsSummary}
            </span>
          );
        },
      },
      {
        key: "due",
        label: "Due",
        width: "115px",
        sortable: true,
        renderCell: (row) => (
          <div className="flex flex-col gap-0.5 py-0.5" title={formatDate(row.createdAt)}>
            <span className="text-[12.5px] font-semibold text-foreground/95 tabular-nums">
              {formatOrderTime(row.createdAt)}
            </span>
          </div>
        ),
      },
      {
        key: "totalPayment",
        label: "Total / payment",
        width: "130px",
        sortable: true,
        renderCell: (row) => {
          const isCod =
            !row.paymentMethod ||
            row.paymentMethod === "Cash on Delivery" ||
            row.paymentMethod.toUpperCase().includes("COD");
          const isUpi = row.paymentMethod?.toUpperCase().includes("UPI");
          const isCard =
            row.paymentMethod?.toUpperCase().includes("CARD") ||
            row.paymentMethod?.toUpperCase().includes("ONLINE");

          const paymentMethodText = isCod
            ? "COD"
            : isUpi
            ? "UPI"
            : isCard
            ? "Card"
            : row.paymentMethod || "COD";

          return (
            <div className="flex flex-col gap-0.5 py-0.5">
              <span className="text-[12.5px] font-semibold text-foreground/95 tabular-nums">
                ₹{row.totalAmount.toLocaleString("en-IN")}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground/80 whitespace-nowrap">
                <span
                  className={cx(
                    "h-1.5 w-1.5 rounded-full shrink-0",
                    isCod ? "bg-amber-400" : "bg-emerald-400",
                  )}
                />
                <span>{paymentMethodText}</span>
              </span>
            </div>
          );
        },
      },
      {
        key: "action",
        label: "Action",
        width: "154px",
        renderCell: (row) => {
          const isPending = row.status === "pending";
          const isConfirmed = row.status === "confirmed";
          const isProcessing = row.status === "processing";
          const isDelivered = row.status === "delivered";
          const isCancelled = row.status === "cancelled";
          const menuOpen = openRowMenu === row.id;

          const isUpdating = updatingOrderIds.has(row.id);

          return (
            <div className="flex items-center justify-between gap-1.5 w-full">
              {isPending ? (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleUpdateOrderStatus(row.id, "confirmed");
                  }}
                  className={cx(
                    "inline-flex items-center justify-center px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-[11px] shadow-2xs transition-colors cursor-pointer whitespace-nowrap",
                    isUpdating && "opacity-75 cursor-not-allowed"
                  )}
                >
                  {isUpdating ? (
                    <>
                      <Loader2 size={11} className="animate-spin mr-1.5" />
                      Updating...
                    </>
                  ) : (
                    "Accept"
                  )}
                </button>
              ) : isConfirmed ? (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleUpdateOrderStatus(row.id, "processing");
                  }}
                  className={cx(
                    "inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-card/90 border border-border/80 hover:bg-muted/70 text-foreground/90 font-medium text-[11px] shadow-2xs transition-colors cursor-pointer whitespace-nowrap",
                    isUpdating && "opacity-75 cursor-not-allowed"
                  )}
                >
                  {isUpdating ? (
                    <>
                      <Loader2 size={11} className="animate-spin mr-1.5" />
                      Updating...
                    </>
                  ) : (
                    "Start preparing"
                  )}
                </button>
              ) : isProcessing ? (
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    void handleUpdateOrderStatus(row.id, "delivered");
                  }}
                  className={cx(
                    "inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-card/90 border border-border/80 hover:bg-muted/70 text-foreground/90 font-medium text-[11px] shadow-2xs transition-colors cursor-pointer whitespace-nowrap",
                    isUpdating && "opacity-75 cursor-not-allowed"
                  )}
                >
                  {isUpdating ? (
                    <>
                      <Loader2 size={11} className="animate-spin mr-1.5" />
                      Updating...
                    </>
                  ) : (
                    "Mark ready"
                  )}
                </button>
              ) : isDelivered ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 whitespace-nowrap">
                  Completed
                </span>
              ) : isCancelled ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedOrder(row);
                  }}
                  className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-card/90 border border-border/80 hover:bg-muted/70 text-muted-foreground hover:text-foreground font-medium text-[11px] shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                >
                  Review
                </button>
              ) : null}

              {/* Three-dots menu trigger */}
              <button
                type="button"
                data-company-actions-trigger="true"
                className="rounded-md p-1 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer shrink-0"
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  if (menuOpen) {
                    setOpenRowMenu(null);
                    return;
                  }
                  const rect = event.currentTarget.getBoundingClientRect();
                  const menuWidth = 180;
                  const viewportWidth =
                    typeof window !== "undefined"
                      ? window.innerWidth
                      : menuWidth + 16;
                  const left = Math.max(
                    8,
                    Math.min(
                      rect.right - menuWidth,
                      viewportWidth - menuWidth - 8,
                    ),
                  );
                  const top = rect.bottom + 6;
                  setMenuPosition({ top, left });
                  setOpenRowMenu(row.id);
                }}
              >
                <EllipsisVertical size={14} />
              </button>
            </div>
          );
        },
      },
    ],
    [
      closeHoverSoon,
      formatDate,
      handleToggleBookmark,
      handleUpdateOrderStatus,
      isBookmarked,
      keepHoverOpen,
      newOrderIds,
      openRowMenu,
      renderOrderHoverContent,
    ],
  );

  // DataTable column definitions for Product Catalog
  const productColumns: DataTableColumn<Product>[] = useMemo(
    () => [
      {
        key: "isActive",
        label: "Status",
        width: "110px",
        sticky: true,
        stickyLeft: "0px",
        renderCell: (row) => (
          <StatusPill
            value={row.stock > 0}
            trueLabel="In Stock"
            falseLabel="Out Stock"
            className="scale-95 origin-left"
          />
        ),
      },
      {
        key: "name",
        label: "Product",
        mobilePrimary: true,
        width: "280px",
        sortable: true,
        sticky: true,
        stickyLeft: "110px",
        renderCell: (row) => (
          <div
            className="flex items-center gap-2 py-0.5"
            onMouseEnter={(e) => {
              keepHoverOpen();
              const rect = e.currentTarget.getBoundingClientRect();
              setHoverPinned(false);
              setHoverCard({
                title: "Product Info",
                subtitle: `${row.sku} — ${row.name}`,
                rect,
                content: (
                  <div className="space-y-2 text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={row.imageUrl || "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80"}
                      alt={row.name}
                      className="h-28 w-full object-cover rounded-lg shadow-xs"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src =
                          "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80";
                      }}
                    />
                    <div className="text-[11px] text-muted-foreground font-medium">
                      {row.description || "Voice Agent Item"}
                    </div>
                    <div className="font-semibold text-foreground/90 border-t border-border/80 pt-1">
                      ₹{row.price.toLocaleString("en-IN")} · {row.stock} in stock
                    </div>
                  </div>
                ),
              });
            }}
            onMouseLeave={closeHoverSoon}
          >
            <button
              type="button"
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                handleToggleBookmark({ id: row.id, label: `${row.sku} — ${row.name}` });
              }}
              className={`shrink-0 text-muted-foreground hover:text-foreground ${
                isBookmarked(row.id) ? "text-foreground" : ""
              } relative group/bookmark cursor-pointer`}
            >
              <Bookmark
                size={14}
                className={isBookmarked(row.id) ? "fill-foreground text-foreground" : ""}
              />
            </button>

            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={row.imageUrl || "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80"}
              alt={row.name}
              className="h-7 w-7 rounded-lg object-cover border border-border shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80";
              }}
            />

            <div className="min-w-0 flex-1">
              <button
                type="button"
                className="text-[12px] font-semibold text-foreground/90 hover:text-emerald-400 block truncate text-left cursor-pointer transition-colors"
                onClick={(e) => {
                  e.preventDefault();
                  setEditingProduct(row);
                }}
              >
                {row.name}
              </button>
            </div>
          </div>
        ),
      },
      {
        key: "sku",
        label: "SKU Code",
        width: "180px",
        sortable: true,
        renderCell: (row) => (
          <span className="font-mono text-[11.5px] font-normal text-muted-foreground/70 whitespace-nowrap">
            {row.sku}
          </span>
        ),
      },
      {
        key: "category",
        label: "Category",
        width: "140px",
        sortable: true,
        renderCell: (row) => {
          const cat = (row.category || "").toLowerCase();
          const isVeg = cat.includes("veg") && !cat.includes("non-veg");
          const isNonVeg = cat.includes("non-veg");
          const isArtisanal = cat.includes("artisanal");
          const isSide = cat.includes("side") || cat.includes("dessert");
          return (
            <span
              className={cx(
                "inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] font-medium tracking-normal whitespace-nowrap",
                isVeg
                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                  : isNonVeg
                  ? "bg-rose-500/10 text-rose-400 border border-rose-500/30"
                  : isArtisanal
                  ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                  : isSide
                  ? "bg-purple-500/10 text-purple-400 border border-purple-500/30"
                  : "bg-muted/50 text-muted-foreground border border-border",
              )}
            >
              <span
                className={cx(
                  "h-1.5 w-1.5 rounded-full shrink-0",
                  isVeg
                    ? "bg-emerald-400"
                    : isNonVeg
                    ? "bg-rose-400"
                    : isArtisanal
                    ? "bg-amber-400"
                    : isSide
                    ? "bg-purple-400"
                    : "bg-muted-foreground",
                )}
              />
              {row.category}
            </span>
          );
        },
      },
      {
        key: "price",
        label: "Price",
        width: "120px",
        sortable: true,
        align: "right",
        renderCell: (row) => (
          <span className="text-[12.5px] font-semibold text-foreground/90 tabular-nums whitespace-nowrap tracking-tight">
            ₹{row.price.toLocaleString("en-IN")}
          </span>
        ),
      },
      {
        key: "stock",
        label: "Stock Units",
        width: "130px",
        sortable: true,
        renderCell: (row) => (
          <span className="text-[11.5px] font-normal text-muted-foreground/80 whitespace-nowrap tabular-nums">
            {row.stock} units
          </span>
        ),
      },
      {
        key: "imageUrl",
        label: "WhatsApp",
        width: "140px",
        renderCell: (row) => (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400/90 whitespace-nowrap">
            <WhatsAppIcon className="h-3.5 w-3.5 fill-emerald-400 shrink-0" />
            <span>Ready</span>
          </span>
        ),
      },
    ],
    [closeHoverSoon, handleToggleBookmark, isBookmarked, keepHoverOpen, newOrderIds],
  );

  return (
    <PermissionGate permission="company_agent.show_menu">
      <div className="relative flex h-full flex-col overflow-hidden bg-card text-foreground">
        {/* Real-time New Order Floating Pop-up Banner */}
        {latestNewOrderPopup && (
          <div className="fixed top-16 right-6 z-50 flex items-center gap-3.5 rounded-xl border border-emerald-500/60 bg-[#0d1411]/95 px-4 py-3 shadow-[0_12px_40px_rgba(16,185,129,0.35)] backdrop-blur-md animate-in slide-in-from-top-4 fade-in duration-300">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-black shadow-md font-semibold">
              <ShoppingCart size={18} />
              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                <span className="relative inline-flex rounded-full h-3 w-3 bg-white" />
              </span>
            </div>
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                  New Voice Order!
                </span>
                <span className="text-[10px] text-muted-foreground">• Just now</span>
              </div>
              <div className="text-[13px] font-semibold text-white/95 truncate max-w-[220px]">
                {latestNewOrderPopup.orderNumber} · {latestNewOrderPopup.customerName}
              </div>
              <div className="text-[11px] text-muted-foreground">
                ₹{latestNewOrderPopup.totalAmount.toLocaleString("en-IN")} · {latestNewOrderPopup.items.length} item{latestNewOrderPopup.items.length > 1 ? "s" : ""}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 pl-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedOrder(latestNewOrderPopup);
                  setLatestNewOrderPopup(null);
                }}
                className="inline-flex h-7 items-center rounded-md bg-emerald-500 px-2.5 text-[11px] font-semibold text-black hover:bg-emerald-400 transition cursor-pointer shadow-xs"
              >
                View
              </button>
              <button
                type="button"
                onClick={() => setLatestNewOrderPopup(null)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-white/10 hover:text-white transition cursor-pointer"
                title="Dismiss"
              >
                <X size={13} />
              </button>
            </div>
          </div>
        )}
        {/* Top Header Filter Strip - strictly matching Sales module */}
        <div className="border-b border-border px-6 py-1.5 min-h-[52px]">
          <div className="flex items-center justify-between gap-3 overflow-x-auto no-scrollbar py-0.5">
            <div className="flex items-center gap-2 shrink-0">
              <div className="flex h-8 items-center rounded-lg border border-border bg-muted/40 p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setQuerySearch("");
                    setPage(0);
                    navigate("/company-agent");
                  }}
                  className={cx(
                    "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-semibold uppercase tracking-wider transition-all cursor-pointer",
                    !isProductsView
                      ? "bg-card text-foreground shadow-xs border border-border/50"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <ShoppingCart size={12} className="text-emerald-500" />
                  Voice Orders ({orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuerySearch("");
                    setPage(0);
                    navigate("/company-agent/products");
                  }}
                  className={cx(
                    "flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[10.5px] font-semibold uppercase tracking-wider transition-all cursor-pointer",
                    isProductsView
                      ? "bg-card text-foreground shadow-xs border border-border/50"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Package size={12} className="text-emerald-500" />
                  Product Catalog ({products.length})
                </button>
              </div>

              <div className="relative w-44 lg:w-52 shrink-0">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                />
                <input
                  className="w-full h-8 rounded-lg border border-border bg-card/60 pl-9 pr-4 text-[12px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:outline-none focus:ring-0 focus:border-border transition-all"
                  placeholder={
                    isProductsView
                      ? "Search catalog SKU, title..."
                      : "Search orders by #, customer..."
                  }
                  value={querySearch}
                  onChange={(e) => {
                    setQuerySearch(e.target.value);
                    setPage(0);
                  }}
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              <FilterDropdown
                value={selectedAgentId}
                onChange={(val) => {
                  setSelectedAgentId(val);
                  setPage(0);
                }}
                options={agents.map((ag) => ({ value: ag.id, label: ag.name }))}
                allLabel="All / shared catalog"
                allValue=""
              />

              {isProductsView ? (
                <FilterDropdown
                  value={queryCategory}
                  onChange={(val) => {
                    setQueryCategory(val);
                    setPage(0);
                  }}
                  options={productCategories}
                  allLabel={`All Categories (${productCategories.length})`}
                />
              ) : (
                <>
                  <StatusFilterDropdown
                    value={queryStatus}
                    onChange={(val) => {
                      setQueryStatus(val);
                      setPage(0);
                    }}
                    options={ORDER_STATUS_OPTIONS}
                  />

                  {/* Filter by Day Dropdown */}
                  <FilterDropdown
                    value={queryDayFilter}
                    onChange={(val) => {
                      if (val === "custom") {
                        try {
                          datePickerInputRef.current?.showPicker?.();
                        } catch {
                          datePickerInputRef.current?.focus();
                        }
                        return;
                      }
                      setQueryDayFilter(val);
                      setCustomDate("");
                      setPage(0);
                    }}
                    options={orderDaysOptions}
                    allLabel="All Days"
                    allValue=""
                  />

                  {/* Calendar Date Picker Trigger Button */}
                  <div className="relative flex items-center shrink-0">
                    <input
                      ref={datePickerInputRef}
                      type="date"
                      value={customDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomDate(val);
                        setQueryDayFilter(val ? "custom" : "");
                        setPage(0);
                      }}
                      className="sr-only"
                      tabIndex={-1}
                      aria-hidden="true"
                    />
                    {customDate ? (
                      <div className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-medium text-emerald-400 shadow-2xs">
                        <Calendar size={12} />
                        <span>{customDate}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomDate("");
                            setQueryDayFilter("");
                            setPage(0);
                          }}
                          className="ml-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                          title="Clear date"
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            datePickerInputRef.current?.showPicker?.();
                          } catch {
                            datePickerInputRef.current?.focus();
                          }
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card/60 text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground transition-colors shadow-xs cursor-pointer shrink-0"
                        title="Pick custom date from calendar"
                      >
                        <Calendar size={13} />
                      </button>
                    )}
                  </div>
                </>
              )}

              <button
                type="button"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border/80 bg-card/60 text-[11px] font-medium text-muted-foreground/80 hover:text-foreground hover:border-border hover:bg-muted/50 transition-colors shadow-xs cursor-pointer"
                onClick={() => {
                  setQuerySearch("");
                  setQueryStatus("");
                  setQueryCategory("");
                  setQueryStockFilter("");
                  setQueryDayFilter("");
                  setCustomDate("");
                  void loadCompanyAgentData();
                }}
              >
                <RefreshCw size={12} />
                Refresh
              </button>
            </div>
          </div>
        </div>

        {/* Sub-bar with Showing count and View-Specific Stats */}
        <div className="flex items-center justify-between gap-3 px-6 py-2 text-[12px] font-medium text-muted-foreground border-b border-border/60 bg-card/40 min-h-[44px] h-[44px] overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-2 shrink-0 min-w-[150px]">
            <span className="text-[11.5px] font-normal text-muted-foreground/75 tracking-tight">
              Showing <span className="font-medium text-foreground/90">{startIdx}</span>–<span className="font-medium text-foreground/90">{endIdx}</span> of <span className="font-medium text-foreground/90">{currentCount}</span>
            </span>
          </div>

          {!isProductsView ? (
            /* Voice Orders View: Order Accepting Toggle + Order Stats */
            <div className="flex items-center gap-3 flex-wrap">
              {/* Order Accepting ON / OFF Switch */}
              <div className="flex items-center gap-2.5 rounded-lg border border-border/80 bg-card/90 px-3 py-1 shadow-2xs">
                <span className="relative flex h-2 w-2 shrink-0">
                  {isAcceptingOrders && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  )}
                  <span
                    className={cx(
                      "relative inline-flex rounded-full h-2 w-2",
                      isAcceptingOrders ? "bg-emerald-500" : "bg-amber-500",
                    )}
                  />
                </span>
                <span className="text-[11px] font-medium tracking-normal select-none text-foreground/90 whitespace-nowrap">
                  {isAcceptingOrders ? "Order Accepting: ON" : "Order Accepting: OFF"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAcceptingOrders}
                  onClick={handleToggleAcceptingOrders}
                  className={cx(
                    "relative inline-flex h-4.5 w-8 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                    isAcceptingOrders ? "bg-emerald-600 hover:bg-emerald-500" : "bg-muted-foreground/30 hover:bg-muted-foreground/40",
                  )}
                  title={isAcceptingOrders ? "Click to turn OFF order accepting" : "Click to turn ON order accepting"}
                >
                  <span
                    className={cx(
                      "pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out",
                      isAcceptingOrders ? "translate-x-3.5" : "translate-x-0",
                    )}
                  />
                </button>
              </div>

              {/* Subtle Divider */}
              <div className="h-4 w-px bg-border/70 select-none hidden sm:block" />

              {/* Unified Segmented Metrics Group (Display / Viewing Only) */}
              <div className="flex max-w-full items-center overflow-x-auto rounded-lg border border-border/80 bg-card/70 p-0.5 shadow-2xs divide-x divide-border/60 text-[11px] select-none">
                {/* Total Products */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <Package size={11} className="text-emerald-500" />
                  <span>Total Products: <span className="font-semibold text-foreground/90">{products.length}</span></span>
                </div>

                {/* Pending */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  <span>Pending: <span className="font-semibold text-foreground/90">{orderStats.pending}</span></span>
                </div>

                {/* In Process */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                  <span>In Process: <span className="font-semibold text-foreground/90">{orderStats.processing}</span></span>
                </div>

                {/* Confirmed */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span>Confirmed: <span className="font-semibold text-foreground/90">{orderStats.confirmed}</span></span>
                </div>

                {/* Delivered */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                  <span>Delivered: <span className="font-semibold text-foreground/90">{orderStats.delivered}</span></span>
                </div>
              </div>
            </div>
          ) : (
            /* Product Catalog View: Relevant Product Metrics & Quick Filters */
            <div className="flex items-center gap-3 flex-wrap">
              {/* Unified Segmented Product Metrics Group (Display / Viewing Only) */}
              <div className="flex max-w-full items-center overflow-x-auto rounded-lg border border-border/80 bg-card/70 p-0.5 shadow-2xs divide-x divide-border/60 text-[11px] select-none">
                {/* Total Products */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <Package size={11} className="text-emerald-500" />
                  <span>All Items: <span className="font-semibold text-foreground/90">{productStats.total}</span></span>
                </div>

                {/* In Stock */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  <span>In Stock: <span className="font-semibold text-foreground/90">{productStats.inStock}</span></span>
                </div>

                {/* Low Stock */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  <span>Low Stock: <span className="font-semibold text-foreground/90">{productStats.lowStock}</span></span>
                </div>

                {/* Out of Stock */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                  <span>Out of Stock: <span className="font-semibold text-foreground/90">{productStats.outOfStock}</span></span>
                </div>

                {/* WhatsApp Ready */}
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 font-medium text-muted-foreground/80">
                  <WhatsAppIcon className="h-3.5 w-3.5 fill-emerald-400" />
                  <span>WhatsApp Ready: <span className="font-semibold text-foreground/90">{productStats.withImage}</span></span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Data Table & Pagination Section with comfortable top spacing */}
        <div className="flex flex-1 min-h-0 flex-col overflow-hidden pt-2">
          <div className="flex-1 min-h-0 overflow-hidden">
            {!isProductsView ? (
              <DataTable
                columns={orderColumns}
                data={pagedOrders}
                loading={loading}
                sortState={sortState}
                onSortChange={setSortState}
                rowKey={(r) => r.id}
                onRowClick={(row) => setSelectedOrder(row)}
                rowClassName={(row) => {
                  if (newOrderIds.has(row.id)) {
                    return "animate-new-order-row bg-emerald-500/15";
                  }
                  return "";
                }}
              />
            ) : (
              <DataTable
                columns={productColumns}
                data={pagedProducts}
                loading={loading}
                sortState={sortState}
                onSortChange={setSortState}
                rowKey={(r) => r.id}
                onRowClick={(row) => {
                  if (canProductWrite) setEditingProduct(row);
                }}
                rowActions={(row) => {
                  const key = row.id;
                  const menuOpen = openRowMenu === key;
                  return (
                    <div className="relative flex items-center justify-end px-2 z-20">
                      <button
                        type="button"
                        data-company-actions-trigger="true"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer"
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          if (menuOpen) {
                            setOpenRowMenu(null);
                            return;
                          }
                          const rect = event.currentTarget.getBoundingClientRect();
                          const menuWidth = 180;
                          const viewportWidth =
                            typeof window !== "undefined"
                              ? window.innerWidth
                              : menuWidth + 16;
                          const left = Math.max(
                            8,
                            Math.min(
                              rect.right - menuWidth,
                              viewportWidth - menuWidth - 8,
                            ),
                          );
                          const top = rect.bottom + 6;
                          setMenuPosition({ top, left });
                          setOpenRowMenu(key);
                        }}
                      >
                        <EllipsisVertical size={16} />
                      </button>
                    </div>
                  );
                }}
              />
            )}
          </div>

          <Pagination
            page={page}
            totalPages={totalPages}
            pageSize={pageSize}
            onFirst={() => setPage(0)}
            onPrev={() => setPage((p) => Math.max(0, p - 1))}
            onNext={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            onLast={() => setPage(totalPages - 1)}
            onPageSizeChange={(value) => {
              setPageSize(value);
              setPage(0);
            }}
          />
        </div>

        {/* Floating Action Menu Portal */}
        {openRowMenu &&
          menuPosition &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              data-company-actions-menu="true"
              className="fixed z-[9999] w-48 rounded-xl border border-border bg-card p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
              style={{ top: `${menuPosition.top}px`, left: `${menuPosition.left}px` }}
            >
              {!isProductsView ? (
                <>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                    onClick={() => {
                      const found = orders.find((o) => o.id === openRowMenu);
                      setOpenRowMenu(null);
                      if (found) setSelectedOrder(found);
                    }}
                  >
                    <Eye size={13} className="text-slate-400" />
                    View order details
                  </button>
                  {canOrderWrite && <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                    onClick={() => {
                      handleUpdateOrderStatus(openRowMenu, "confirmed");
                      setOpenRowMenu(null);
                    }}
                  >
                    <CheckCircle2 size={13} className="text-emerald-500" />
                    Confirm order
                  </button>}
                  {canOrderWrite && (
                    <button
                      type="button"
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-rose-500 hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                      onClick={() => void handleDeleteOrder(openRowMenu)}
                    >
                      <Trash2 size={13} className="text-rose-500" />
                      Delete order
                    </button>
                  )}
                </>
              ) : (
                <>
                  {canProductWrite && <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
                    onClick={() => {
                      const found = products.find((p) => p.id === openRowMenu);
                      setOpenRowMenu(null);
                      if (found) setEditingProduct(found);
                    }}
                  >
                    <Pencil size={13} className="text-slate-400" />
                    Edit item details
                  </button>}
                  {canProductWrite && <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12px] font-semibold text-rose-500 hover:bg-rose-500/10 hover:text-rose-400 cursor-pointer"
                    onClick={() => void handleDeleteProduct(openRowMenu)}
                  >
                    <Trash2 size={13} className="text-rose-500" />
                    Delete product
                  </button>}
                </>
              )}
            </div>,
            document.body,
          )}

        {/* HoverCard Preview Portal */}
        {hoverCard && (
          <HoverCard
            open={Boolean(hoverCard)}
            anchorRect={hoverCard.rect}
            title={hoverCard.title}
            subtitle={hoverCard.subtitle}
            showClose={Boolean(hoverCard.title)}
            onClose={() => setHoverCard(null)}
            onMouseEnter={keepHoverOpen}
            onMouseLeave={closeHoverSoon}
            maxHeight={640}
            className="w-[calc(100vw-2rem)] max-w-[360px] border border-white/[0.08] bg-[#16171d] text-foreground shadow-[0_24px_50px_rgba(0,0,0,0.85)] rounded-2xl overflow-hidden"
            contentClassName={hoverCard.title ? "px-4 py-4" : "p-0 overflow-hidden"}
          >
            {hoverCard.content}
          </HoverCard>
        )}

        {/* Order Details Drawer */}
        <WorkspacePanel
          isOpen={Boolean(selectedOrder)}
          onClose={() => setSelectedOrder(null)}
          title={
            selectedOrder
              ? `${selectedOrder.orderNumber} · ${selectedOrder.customerName}`
              : "Order details"
          }
          subtitle="Voice Order"
          description=""
          widthClass="w-full max-w-[1360px] sm:w-[94vw]"
          panelClassName="bg-[#010409]"
          isEditorPanel={false}
          contentClassName="overflow-hidden bg-[#010409]"
        >
          {selectedOrder && (
            <div className="flex h-full min-h-0 flex-col bg-[#010409] text-foreground overflow-hidden">
              {/* Header Status Bar & Telephony Metadata (Fixed at top) */}
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b border-border/50 bg-[#0D1117] px-6 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 rounded-lg border border-border/50 bg-[#010409] p-0.5">
                    {(
                      [
                        { id: "pending", label: "Pending", color: "bg-amber-500/15 text-amber-400 border-amber-500/30", icon: Clock },
                        { id: "confirmed", label: "Confirmed", color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", icon: CheckCircle2 },
                        { id: "preparing", label: "Preparing", color: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30", icon: Clock },
                        { id: "prepared", label: "Prepared", color: "bg-indigo-500/15 text-indigo-400 border-indigo-500/30", icon: CheckCircle2 },
                        { id: "processing", label: "In Process", color: "bg-sky-500/15 text-sky-400 border-sky-500/30", icon: Clock },
                        { id: "out_for_delivery", label: "Out for delivery", color: "bg-violet-500/15 text-violet-400 border-violet-500/30", icon: Navigation },
                        { id: "delivered", label: "Delivered", color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30", icon: CheckCircle2 },
                        { id: "cancelled", label: "Cancelled", color: "bg-rose-500/15 text-rose-400 border-rose-500/30", icon: X },
                      ] as const
                    ).map((st) => {
                      const active = selectedOrder.status === st.id;
                      const Icon = st.icon;
                      const isUpdatingThis = updatingOrderIds.has(selectedOrder.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={isUpdatingThis}
                          onClick={() =>
                            handleUpdateOrderStatus(
                              selectedOrder.id,
                              st.id as VoiceOrder["status"],
                            )
                          }
                          className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            active
                              ? `${st.color} border shadow-xs`
                              : "text-muted-foreground hover:bg-muted/40 hover:text-foreground border border-transparent"
                          } ${isUpdatingThis ? "opacity-70 cursor-not-allowed" : ""}`}
                        >
                          {active && (isUpdatingThis ? <Loader2 className="h-3 w-3 animate-spin" /> : <Icon className="h-3 w-3" />)}
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-[#010409] px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    <Headphones className="h-3.5 w-3.5 text-primary" />
                    <span>Duration: <strong className="text-foreground">{selectedOrder.callDuration || "VoiceLink Call"}</strong></span>
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(selectedOrder.callReference);
                      notify("info", "Call SID copied to clipboard");
                    }}
                    className="flex items-center gap-1.5 rounded-lg border border-border/60 bg-[#010409] px-2.5 py-1 text-xs font-mono text-muted-foreground hover:text-foreground hover:bg-muted/40 transition cursor-pointer"
                    title="Click to copy full Call SID"
                  >
                    <Copy className="h-3 w-3" />
                    <span>SID: {selectedOrder.callReference.slice(0, 8)}...</span>
                  </button>
                </div>
              </div>

              {/* Main Two-Column Canvas (Fixed height, strictly contained, no outer scroll!) */}
              <div className="flex-1 min-h-0 p-5 bg-[#010409] overflow-hidden">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-full max-w-[1360px] mx-auto overflow-hidden">
                  {/* Left Column: Items & Customer Details (Smooth internal scroll if many items) */}
                  <div className="lg:col-span-6 xl:col-span-7 h-full min-h-0 overflow-y-auto pr-1">
                    <section className="rounded-2xl border border-border/60 bg-[#0D1117] p-5 space-y-5 shadow-xs">
                      {/* Section 1: Order Items */}
                      <div>
                        <div className="flex items-center justify-between pb-3 border-b border-border/50">
                          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/75">
                            Items in Order ({selectedOrder.items.reduce((acc, i) => acc + (i.quantity || 1), 0)})
                          </h3>
                          <span className="text-xs text-muted-foreground">Price</span>
                        </div>

                        <div className="divide-y divide-border/40">
                          {selectedOrder.items.map((item) => {
                            const resolvedImage = resolveProductImage(item, products);
                            return (
                              <div
                                key={item.id}
                                className="flex items-center gap-3.5 py-3"
                              >
                                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border/60 bg-muted/30">
                                  {resolvedImage ? (
                                    /* eslint-disable-next-line @next/next/no-img-element */
                                    <img
                                      src={resolvedImage}
                                      alt={item.name}
                                      className="h-full w-full object-cover"
                                      onError={(e) => {
                                        (e.currentTarget as HTMLElement).style.display = "none";
                                      }}
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-muted-foreground/60">
                                      <ShoppingBag className="h-5 w-5" />
                                    </div>
                                  )}
                                </div>

                                <div className="min-w-0 flex-1">
                                  <h4 className="truncate text-xs font-semibold text-foreground">
                                    {item.name}
                                  </h4>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    <span className="font-mono text-muted-foreground/80">{item.sku}</span>
                                    <span className="mx-1.5">·</span>
                                    <span>Qty: {item.quantity}</span>
                                    <span className="mx-1.5">·</span>
                                    <span>₹{item.unitPrice.toLocaleString("en-IN")} each</span>
                                  </p>
                                </div>

                                <div className="text-right shrink-0">
                                  <span className="text-xs font-semibold tabular-nums text-foreground/90">
                                    ₹{(item.unitPrice * item.quantity).toLocaleString("en-IN")}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Flat Financial Summary */}
                        <div className="pt-4 border-t border-border/50 space-y-2 text-xs">
                          <div className="flex items-center justify-between text-muted-foreground">
                            <span>Cart Subtotal</span>
                            <span className="font-medium text-foreground tabular-nums">
                              ₹{selectedOrder.totalAmount.toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="flex items-center justify-between text-muted-foreground">
                            <span>Fulfillment & Delivery</span>
                            <span className="font-medium text-emerald-400">Free</span>
                          </div>
                          <div className="flex items-center justify-between pt-2.5 border-t border-border/40">
                            <div>
                              <span className="text-xs font-semibold text-foreground">Total Amount</span>
                              <span className="block text-[11px] text-muted-foreground">
                                via {selectedOrder.paymentMethod}
                              </span>
                            </div>
                            <span className="text-[15px] font-semibold tabular-nums text-foreground/95">
                              ₹{selectedOrder.totalAmount.toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Section 2: Customer & Delivery Details */}
                      <div className="pt-5 border-t border-border/50 space-y-3.5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/75">
                            Customer & Delivery
                          </h3>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveHubTab("whatsapp");
                              handleSendWhatsAppMessage(
                                `Hi ${selectedOrder.customerName}, please confirm your complete delivery address for order ${selectedOrder.orderNumber}.`
                              );
                            }}
                            className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 hover:text-emerald-300 font-medium cursor-pointer transition"
                          >
                            <WhatsAppIcon className="h-3 w-3 fill-emerald-400" />
                            <span>Verify Address via WhatsApp</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-[90px_1fr] items-baseline gap-y-2.5 text-xs">
                          <span className="text-muted-foreground font-normal">Customer</span>
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-foreground">{selectedOrder.customerName}</span>
                            {selectedOrder.customerPhone && selectedOrder.customerPhone !== "Unknown phone" && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(selectedOrder.customerPhone);
                                  notify("info", "Phone number copied to clipboard");
                                }}
                                className="font-mono text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 transition cursor-pointer"
                              >
                                <Copy className="h-3 w-3" />
                                <span>{selectedOrder.customerPhone}</span>
                              </button>
                            )}
                          </div>

                          <span className="text-muted-foreground font-normal">Delivery</span>
                          <span className="text-foreground leading-relaxed">
                            {selectedOrder.deliveryAddress}
                          </span>

                          <span className="text-muted-foreground font-normal">Payment</span>
                          <span className="font-medium text-foreground">
                            {selectedOrder.paymentMethod}
                          </span>
                        </div>

                        {/* Address Missing Quick Action */}
                        {(!selectedOrder.deliveryAddress ||
                          selectedOrder.deliveryAddress.toLowerCase().includes("not captured") ||
                          selectedOrder.deliveryAddress.toLowerCase().includes("unknown")) && (
                          <div className="flex items-center justify-between rounded-xl bg-amber-500/[0.08] border border-amber-500/20 px-3.5 py-2 text-xs">
                            <span className="text-[11px] text-amber-300 font-medium">Delivery address not captured</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveHubTab("whatsapp");
                                  handleSendWhatsAppMessage(
                                    `Hi ${selectedOrder.customerName}, could you please share your delivery address for order ${selectedOrder.orderNumber}?`
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer"
                              >
                                <WhatsAppIcon className="h-2.5 w-2.5 fill-white" />
                                <span>Ask on WhatsApp</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  </div>

                  {/* Right Column: Dedicated WhatsApp Meta API Chatbox & Voice Transcript Hub */}
                  <div className="lg:col-span-6 xl:col-span-5 h-full min-h-0 flex flex-col">
                    <section className="rounded-2xl border border-border/50 bg-[#0D1117] flex flex-col h-full shadow-xs overflow-hidden">
                      {/* Top Action Bar with Customer Identity & In-Place Editing */}
                      <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-border/50 bg-[#0D1117] gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="relative shrink-0">
                            <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-500/15 text-xs font-semibold text-emerald-400 border border-emerald-500/25">
                              {(selectedOrder.customerName || selectedOrder.customerPhone || "C").slice(0, 1).toUpperCase()}
                            </div>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0D1117] ${
                                isMetaConnected ? "bg-emerald-400" : "bg-emerald-400/60"
                              }`}
                              title={isMetaConnected ? "Meta API Connected" : "Meta API Ready"}
                            />
                          </div>

                          {!isEditingHeaderCustomer ? (
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 group">
                                <h3
                                  onClick={() => handleStartEditHeaderCustomer(false)}
                                  className="text-xs font-semibold text-foreground/90 truncate cursor-pointer hover:text-emerald-400 transition"
                                  title="Click to edit name"
                                >
                                  {selectedOrder.customerName || "Unknown customer"}
                                </h3>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditHeaderCustomer(false)}
                                  className="text-muted-foreground/50 hover:text-foreground opacity-60 hover:opacity-100 transition p-0.5 cursor-pointer"
                                  title="Edit customer details"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                </button>
                              </div>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {selectedOrder.customerPhone && selectedOrder.customerPhone !== "Unknown phone" ? (
                                  <p
                                    onClick={() => handleStartEditHeaderCustomer(true)}
                                    className="text-[11px] text-muted-foreground font-mono truncate cursor-pointer hover:text-emerald-400 transition"
                                    title="Click to edit phone"
                                  >
                                    {selectedOrder.customerPhone}
                                  </p>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditHeaderCustomer(true)}
                                    className="text-[11px] text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1 cursor-pointer transition"
                                  >
                                    <Plus className="h-3 w-3" />
                                    <span>Add phone number</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 min-w-0 flex-1">
                              <div className="flex flex-col gap-1 min-w-0 flex-1 max-w-[210px]">
                                <input
                                  type="text"
                                  value={headerCustomerName}
                                  onChange={(e) => setHeaderCustomerName(e.target.value)}
                                  placeholder="Customer name"
                                  autoFocus={!focusPhoneOnEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleSaveHeaderCustomer();
                                    if (e.key === "Escape") setIsEditingHeaderCustomer(false);
                                  }}
                                  className="chat-transparent-input text-xs font-semibold text-foreground bg-[#14151f] border border-border/70 rounded-md px-2 py-0.5 focus:border-emerald-500/80 outline-none w-full placeholder:text-muted-foreground/60"
                                />
                                <input
                                  ref={headerPhoneInputRef}
                                  type="text"
                                  value={headerCustomerPhone}
                                  onChange={(e) => setHeaderCustomerPhone(e.target.value)}
                                  placeholder="Phone (+91...)"
                                  autoFocus={focusPhoneOnEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") handleSaveHeaderCustomer();
                                    if (e.key === "Escape") setIsEditingHeaderCustomer(false);
                                  }}
                                  className="chat-transparent-input text-[11px] font-mono text-foreground bg-[#14151f] border border-border/70 rounded-md px-2 py-0.5 focus:border-emerald-500/80 outline-none w-full placeholder:text-muted-foreground/60"
                                />
                              </div>
                              <div className="flex flex-col gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={handleSaveHeaderCustomer}
                                  className="rounded-md bg-emerald-600 hover:bg-emerald-500 px-2 py-0.5 text-[11px] font-semibold text-white transition flex items-center justify-center gap-1 cursor-pointer shadow-xs"
                                  title="Save customer details"
                                >
                                  <Check className="h-3 w-3" />
                                  <span>Save</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIsEditingHeaderCustomer(false)}
                                  className="rounded-md hover:bg-white/10 px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground transition flex items-center justify-center cursor-pointer"
                                  title="Cancel"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Trigger AI Call Quick Action */}
                        <button
                          type="button"
                          onClick={() => {
                            if (!cleanOrderPhone || cleanOrderPhone.length < 8) {
                              notify("info", "Please enter a customer phone number first.");
                              handleStartEditHeaderCustomer(true);
                              return;
                            }
                            handleTriggerAiCall();
                          }}
                          disabled={isCallingCustomer}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 px-2.5 py-1 text-xs font-semibold text-violet-300 transition cursor-pointer disabled:opacity-50 shrink-0"
                          title="Trigger AI voice agent Ava to call customer"
                        >
                          <PhoneCall
                            className={`h-3 w-3 ${
                              isCallingCustomer ? "animate-pulse text-amber-400" : "text-violet-400"
                            }`}
                          />
                          <span>{isCallingCustomer ? "Dialing..." : "Call"}</span>
                        </button>
                      </div>

                      {/* Segmented Switcher: WhatsApp Chat vs Call Audio & Transcript */}
                      <div className="shrink-0 flex items-center gap-1 border-b border-border/40 bg-[#010409]/60 px-3 py-1.5">
                        <button
                          type="button"
                          onClick={() => setActiveHubTab("whatsapp")}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            activeHubTab === "whatsapp"
                              ? "bg-[#1f2030] text-white"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <WhatsAppIcon className="h-3 w-3 fill-emerald-400" />
                          <span>Chat</span>
                          {Boolean(
                            (waConversationQuery.data?.messages?.length || 0) +
                              localWhatsAppMessages.filter((m) => m.phone === cleanOrderPhone).length,
                          ) && (
                            <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-300">
                              {(waConversationQuery.data?.messages?.length || 0) +
                                localWhatsAppMessages.filter((m) => m.phone === cleanOrderPhone).length}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveHubTab("transcript")}
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                            activeHubTab === "transcript"
                              ? "bg-[#1f2030] text-white"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <Headphones className="h-3 w-3 text-violet-400" />
                          <span>Transcript</span>
                          {selectedOrder.callDuration && (
                            <span className="text-[10px] text-muted-foreground font-normal">
                              ({selectedOrder.callDuration})
                            </span>
                          )}
                        </button>
                      </div>

                      {/* Tab 1: Dedicated WhatsApp Direct Chat */}
                      {activeHubTab === "whatsapp" ? (
                        <>
                          {/* WhatsApp Chat Stream (Scrollable message bubbles) */}
                          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 select-text bg-[#0D1117] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                            {/* Server Messages from Meta WhatsApp DB */}
                            {(waConversationQuery.data?.messages ?? []).map((msg) => {
                              const outbound = msg.direction === "OUTBOUND";
                              const formattedTime = msg.createdAt
                                ? new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                : "";
                              return (
                                <div key={msg.id} className={`flex ${outbound ? "justify-end" : "justify-start"}`}>
                                  <div
                                    className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs shadow-xs leading-relaxed ${
                                      outbound
                                        ? "rounded-br-xs bg-[#193b28] text-emerald-50 border border-emerald-500/25"
                                        : "rounded-bl-xs bg-[#1a1e29] text-slate-100 border border-white/5"
                                    }`}
                                  >
                                    <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground">
                                      {outbound && <WhatsAppIcon className="h-2.5 w-2.5 fill-emerald-400" />}
                                      <span className={outbound ? "text-emerald-400" : ""}>
                                        {outbound ? "You" : selectedOrder.customerName}
                                      </span>
                                      <span className="font-normal">{formattedTime}</span>
                                    </div>
                                    <p className="whitespace-pre-wrap break-words">{msg.body || (msg.templateName ? `Template · ${msg.templateName}` : "Message")}</p>
                                    <div className="mt-0.5 flex justify-end items-center gap-1 text-[10px] text-emerald-300/80">
                                      {outbound && (
                                        msg.status === "READ" ? <CheckCheck className="h-3 w-3 text-sky-400" /> :
                                        msg.status === "DELIVERED" ? <CheckCheck className="h-3 w-3 text-emerald-300" /> :
                                        <Check className="h-3 w-3 text-slate-400" />
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                            {/* Local Optimistic WhatsApp Messages */}
                            {localWhatsAppMessages
                              .filter((m) => m.phone === cleanOrderPhone)
                              .map((msg) => {
                                const formattedTime = new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                });
                                return (
                                  <div key={msg.id} className="flex justify-end">
                                    <div className="max-w-[82%] rounded-2xl rounded-br-xs bg-[#193b28] text-emerald-50 border border-emerald-500/25 px-3.5 py-2 text-xs shadow-xs leading-relaxed">
                                      <div className="mb-0.5 flex items-center gap-1.5 text-[10px] font-semibold text-emerald-400">
                                        <WhatsAppIcon className="h-2.5 w-2.5 fill-emerald-400" />
                                        <span>You</span>
                                        <span className="font-normal text-muted-foreground">{formattedTime}</span>
                                      </div>
                                      <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                                      <div className="mt-0.5 flex justify-end items-center gap-1 text-[10px] text-emerald-300/80">
                                        {msg.status === "READ" ? (
                                          <CheckCheck className="h-3 w-3 text-sky-400" />
                                        ) : msg.status === "DELIVERED" ? (
                                          <CheckCheck className="h-3 w-3 text-emerald-300" />
                                        ) : (
                                          <Check className="h-3 w-3 text-slate-400" />
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}

                            {/* Clean Empty State when no messages sent yet */}
                            {!(waConversationQuery.data?.messages?.length) &&
                              !localWhatsAppMessages.filter((m) => m.phone === cleanOrderPhone).length && (
                                <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground space-y-1.5 select-none my-auto">
                                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400">
                                    <WhatsAppIcon className="h-5 w-5 fill-emerald-400" />
                                  </div>
                                  <h4 className="text-xs font-semibold text-foreground">Direct WhatsApp Chat</h4>
                                  <p className="text-[11px] text-muted-foreground max-w-xs">
                                    Send address verifications, location requests, or custom messages directly to {selectedOrder.customerName}.
                                  </p>
                                </div>
                              )}
                            <div ref={chatEndRef} />
                          </div>

                          {/* Direct Send Options Bar (1-Click Instant Dispatch via Meta API) */}
                          <div className="shrink-0 px-3 py-2 bg-[#010409]/60 border-t border-border/40">
                            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                              {directSendPresets.map((preset) => {
                                const Icon = preset.icon;
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    disabled={sendWhatsAppMutation.isPending || (!cleanOrderPhone || cleanOrderPhone.length < 8)}
                                    onClick={() => handleSendWhatsAppMessage(preset.text(selectedOrder))}
                                    className="inline-flex items-center gap-1.5 rounded-full bg-[#181926] hover:bg-[#202234] border border-border/40 px-2.5 py-1 text-[11px] font-medium text-foreground transition cursor-pointer disabled:opacity-40 shrink-0"
                                    title={`Send: "${preset.text(selectedOrder)}"`}
                                  >
                                    <Icon className="h-3 w-3 text-emerald-400 shrink-0" />
                                    <span>{preset.label}</span>
                                  </button>
                                );
                              })}

                              {/* Approved Meta Templates Dropdown if available */}
                              {approvedTemplates.length > 0 && (
                                <select
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleSendTemplate(e.target.value);
                                      e.target.value = "";
                                    }
                                  }}
                                  className="h-6 rounded-full border border-border/70 bg-[#0D1117] px-2.5 text-[11px] text-muted-foreground outline-none hover:text-foreground cursor-pointer shrink-0"
                                  defaultValue=""
                                >
                                  <option value="" disabled>Template ▾</option>
                                  {approvedTemplates.map((t) => (
                                    <option key={`${t.name}:${t.language}`} value={t.name}>
                                      {t.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          </div>

                          {/* Direct WhatsApp Composer (Pinned at bottom, ZERO text bloat!) */}
                          <div className="shrink-0 p-3 bg-[#0D1117] border-t border-border/50">
                            <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-[#010409] p-1.5 focus-within:border-emerald-500/50 transition">
                              <input
                                type="text"
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSendWhatsAppMessage();
                                  }
                                }}
                                placeholder="Type a message..."
                                style={{ backgroundColor: "transparent", border: "none", outline: "none", boxShadow: "none" }}
                                className="chat-transparent-input flex-1 !bg-transparent px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground !border-none !outline-none !shadow-none"
                              />

                              <button
                                type="button"
                                onClick={() => handleSendWhatsAppMessage()}
                                disabled={sendWhatsAppMutation.isPending || !chatInput.trim() || (!cleanOrderPhone || cleanOrderPhone.length < 8)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition cursor-pointer disabled:opacity-40 shrink-0"
                              >
                                <WhatsAppIcon className="h-3 w-3 fill-white" />
                                <span>Send</span>
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        /* Tab 2: Call Audio & Telephony Transcript */
                        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                          {/* Audio Telephony Player (if recording available) */}
                          {selectedOrderEvidence.recordingUrl && (
                            <div className="shrink-0 p-3.5 border-b border-border/50 bg-[#010409]/70 space-y-1.5">
                              <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                                <span className="flex items-center gap-1.5">
                                  <Headphones className="h-3.5 w-3.5 text-primary" />
                                  <span>Audio Telephony Recording</span>
                                </span>
                                <span className="text-[11px] text-muted-foreground">
                                  {selectedOrder.callDuration}
                                </span>
                              </div>
                              <audio
                                controls
                                className="w-full h-8"
                                src={selectedOrderEvidence.recordingUrl}
                              />
                            </div>
                          )}

                          {/* Telephony Turns */}
                          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 select-text">
                            {selectedOrderEvidence.loading ? (
                              <div className="flex items-center justify-center p-8 text-xs text-muted-foreground">
                                <RefreshCw className="h-4 w-4 animate-spin mr-2 text-primary" />
                                <span>Loading telephony transcript...</span>
                              </div>
                            ) : selectedOrderEvidence.transcript?.turns?.length ? (
                              selectedOrderEvidence.transcript.turns.map((turn: any, idx: number) => {
                                const isCustomer = turn.speaker === "customer" || turn.role === "user";
                                return (
                                  <div
                                    key={turn.id || idx}
                                    className={`flex flex-col space-y-1 ${
                                      isCustomer ? "items-end" : "items-start"
                                    }`}
                                  >
                                    <span className="text-[10px] text-muted-foreground px-1">
                                      {isCustomer ? selectedOrder.customerName : "AI Company Agent (Ava)"}
                                    </span>
                                    <div
                                      className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                                        isCustomer
                                          ? "rounded-tr-xs bg-muted/80 text-foreground"
                                          : "rounded-tl-xs bg-violet-500/10 text-foreground border border-violet-500/20"
                                      }`}
                                    >
                                      {turn.text || turn.content || ""}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              selectedOrder.conversationTranscript
                                .filter((t) => !t.speaker.includes("WhatsApp"))
                                .map((msg, idx) => {
                                  const isCustomer = msg.speaker === "Customer";
                                  const isOutboundAi = msg.speaker.includes("Outbound");
                                  return (
                                    <div
                                      key={idx}
                                      className={`flex flex-col space-y-1 ${
                                        isCustomer ? "items-end" : "items-start"
                                      }`}
                                    >
                                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground px-1">
                                        {isOutboundAi && <PhoneCall className="h-2.5 w-2.5 text-violet-400" />}
                                        <span className={isOutboundAi ? "text-violet-300 font-semibold" : ""}>
                                          {isCustomer ? selectedOrder.customerName : msg.speaker}
                                        </span>
                                        {msg.time && (
                                          <>
                                            <span>·</span>
                                            <span>{msg.time}</span>
                                          </>
                                        )}
                                      </div>
                                      <div
                                        className={`max-w-[88%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                                          isCustomer
                                            ? "rounded-tr-xs bg-muted/80 text-foreground"
                                            : isOutboundAi
                                            ? "rounded-tl-xs bg-violet-500/15 text-violet-200 border border-violet-500/25"
                                            : "rounded-tl-xs bg-violet-500/10 text-foreground border border-violet-500/20"
                                        }`}
                                      >
                                        {selectedOrderEvidence.error || msg.text}
                                      </div>
                                    </div>
                                  );
                                })
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              </div>
            </div>
          )}
        </WorkspacePanel>

        {/* Add Product Drawer */}
        <WorkspacePanel
          isOpen={isAddProductOpen}
          onClose={() => {
            setIsAddProductOpen(false);
            setAddProductErrors({});
          }}
          title="Add Product / Property to Catalog"
          subtitle="Company Agent"
          description="Enter details, price, inventory, and WhatsApp preview images for the voice agent."
          widthClass="w-full max-w-[800px] sm:w-[90vw]"
        >
          <form
            onSubmit={handleCreateProduct}
            noValidate
            className="sonrat-form agent-config-form flex h-full flex-col justify-between bg-card text-foreground"
          >
            <div className="agent-canvas-surface flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
              {/* Card 1: Product / Property Information */}
              <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                    <Package className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                      Product / Property Information
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Internal reference SKU, catalog category, and caller pitch description
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="add-product-name"
                    className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                  >
                    Product / Property Name <span className="font-medium text-primary">*</span>
                  </label>
                  <input
                    id="add-product-name"
                    value={newProduct.name}
                    onChange={(e) => {
                      setNewProduct({ ...newProduct, name: e.target.value });
                      if (addProductErrors["name"]) {
                        setAddProductErrors((prev) => {
                          const copy = { ...prev };
                          delete copy["name"];
                          return copy;
                        });
                      }
                    }}
                    placeholder="e.g. Sonrat Enterprise Voice Gateway"
                    className="w-full"
                    aria-invalid={Boolean(addProductErrors["name"])}
                    aria-describedby={addProductErrors["name"] ? "add-product-name-error" : undefined}
                  />
                  {addProductErrors["name"] && (
                    <p id="add-product-name-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                      {addProductErrors["name"]}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="add-product-sku"
                      className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                    >
                      SKU Code <span className="font-medium text-primary">*</span>
                    </label>
                    <input
                      id="add-product-sku"
                      value={newProduct.sku}
                      onChange={(e) => {
                        setNewProduct({ ...newProduct, sku: e.target.value });
                        if (addProductErrors["sku"]) {
                          setAddProductErrors((prev) => {
                            const copy = { ...prev };
                            delete copy["sku"];
                            return copy;
                          });
                        }
                      }}
                      placeholder="e.g. SKU-GATEWAY-01"
                      className="w-full"
                      aria-invalid={Boolean(addProductErrors["sku"])}
                      aria-describedby={addProductErrors["sku"] ? "add-product-sku-error" : undefined}
                    />
                    {addProductErrors["sku"] && (
                      <p id="add-product-sku-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                        {addProductErrors["sku"]}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="add-product-category"
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Category
                    </label>
                    <select
                      id="add-product-category"
                      value={newProduct.category}
                      onChange={(e) =>
                        setNewProduct({ ...newProduct, category: e.target.value })
                      }
                      className="w-full cursor-pointer"
                    >
                      <option value="General">General</option>
                      <option value="Hardware">Hardware</option>
                      <option value="Software">Software</option>
                      <option value="Real Estate">Real Estate</option>
                      <option value="Accessories">Accessories</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="add-product-description"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    Description for AI Pitch
                  </label>
                  <textarea
                    id="add-product-description"
                    rows={3}
                    value={newProduct.description}
                    onChange={(e) =>
                      setNewProduct({ ...newProduct, description: e.target.value })
                    }
                    placeholder="Key features and details the AI will explain to callers..."
                    className="min-h-[96px] w-full"
                  />
                </div>
              </section>

              {/* Card 2: Pricing, Inventory & Media */}
              <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                    <DollarSign className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                      Pricing, Inventory &amp; Media
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Voice sales pricing, inventory thresholds, and WhatsApp preview images
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="add-product-price"
                      className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                    >
                      Price (INR ₹) <span className="font-medium text-primary">*</span>
                    </label>
                    <input
                      id="add-product-price"
                      type="number"
                      min={0}
                      step="any"
                      value={newProduct.price}
                      onChange={(e) => {
                        setNewProduct({ ...newProduct, price: Number(e.target.value) });
                        if (addProductErrors["price"]) {
                          setAddProductErrors((prev) => {
                            const copy = { ...prev };
                            delete copy["price"];
                            return copy;
                          });
                        }
                      }}
                      className="w-full"
                      aria-invalid={Boolean(addProductErrors["price"])}
                      aria-describedby={addProductErrors["price"] ? "add-product-price-error" : undefined}
                    />
                    {addProductErrors["price"] && (
                      <p id="add-product-price-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                        {addProductErrors["price"]}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="add-product-stock"
                      className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                    >
                      Available Stock <span className="font-medium text-primary">*</span>
                    </label>
                    <input
                      id="add-product-stock"
                      type="number"
                      min={0}
                      step={1}
                      value={newProduct.stock}
                      onChange={(e) => {
                        setNewProduct({ ...newProduct, stock: Number(e.target.value) });
                        if (addProductErrors["stock"]) {
                          setAddProductErrors((prev) => {
                            const copy = { ...prev };
                            delete copy["stock"];
                            return copy;
                          });
                        }
                      }}
                      className="w-full"
                      aria-invalid={Boolean(addProductErrors["stock"])}
                      aria-describedby={addProductErrors["stock"] ? "add-product-stock-error" : undefined}
                    />
                    {addProductErrors["stock"] && (
                      <p id="add-product-stock-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                        {addProductErrors["stock"]}
                      </p>
                    )}
                  </div>
                </div>

                <ProductImageUpload
                  idPrefix="add-product"
                  imageUrl={newProduct.imageUrl}
                  onImageUrlChange={(val) =>
                    setNewProduct({ ...newProduct, imageUrl: val })
                  }
                  imageFile={newProduct.imageFile}
                  onImageFileChange={(file) =>
                    setNewProduct({ ...newProduct, imageFile: file })
                  }
                  helperText="Upload JPEG, PNG, or WebP up to 10 MB, or keep using an external URL."
                />
              </section>
            </div>

            <div className="agent-footer-surface flex items-center justify-end gap-3 border-t px-6 py-3.5">
              <button
                type="button"
                onClick={() => {
                  setIsAddProductOpen(false);
                  setAddProductErrors({});
                }}
                className="h-9 rounded-lg border border-border px-4 text-xs font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                Save Product
              </button>
            </div>
          </form>
        </WorkspacePanel>

        {/* Edit Product Drawer */}
        <WorkspacePanel
          isOpen={Boolean(editingProduct)}
          onClose={() => {
            setEditingProduct(null);
            setEditProductErrors({});
          }}
          title={editingProduct ? `Edit ${editingProduct.name}` : "Edit product"}
          subtitle="Product Catalog"
          description="Update pricing, stock availability, and image for voice commerce."
          widthClass="w-full max-w-[800px] sm:w-[90vw]"
        >
          {editingProduct && (
            <div className="sonrat-form agent-config-form flex h-full flex-col justify-between bg-card text-foreground">
              <div className="agent-canvas-surface flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
                {/* Card 1: Product / Property Information */}
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                  <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                      <Package className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Product / Property Information
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Internal reference SKU, catalog category, and caller pitch description
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-product-name"
                      className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                    >
                      Product / Property Name <span className="font-medium text-primary">*</span>
                    </label>
                    <input
                      id="edit-product-name"
                      value={editingProduct.name}
                      onChange={(e) => {
                        setEditingProduct({ ...editingProduct, name: e.target.value });
                        if (editProductErrors["name"]) {
                          setEditProductErrors((prev) => {
                            const copy = { ...prev };
                            delete copy["name"];
                            return copy;
                          });
                        }
                      }}
                      className="w-full"
                      aria-invalid={Boolean(editProductErrors["name"])}
                      aria-describedby={editProductErrors["name"] ? "edit-product-name-error" : undefined}
                    />
                    {editProductErrors["name"] && (
                      <p id="edit-product-name-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                        {editProductErrors["name"]}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-product-sku"
                        className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                      >
                        SKU Code <span className="font-medium text-primary">*</span>
                      </label>
                      <input
                        id="edit-product-sku"
                        value={editingProduct.sku}
                        onChange={(e) => {
                          setEditingProduct({ ...editingProduct, sku: e.target.value });
                          if (editProductErrors["sku"]) {
                            setEditProductErrors((prev) => {
                              const copy = { ...prev };
                              delete copy["sku"];
                              return copy;
                            });
                          }
                        }}
                        className="w-full"
                        aria-invalid={Boolean(editProductErrors["sku"])}
                        aria-describedby={editProductErrors["sku"] ? "edit-product-sku-error" : undefined}
                      />
                      {editProductErrors["sku"] && (
                        <p id="edit-product-sku-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                          {editProductErrors["sku"]}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-product-category"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Category
                      </label>
                      <select
                        id="edit-product-category"
                        value={editingProduct.category}
                        onChange={(e) =>
                          setEditingProduct({ ...editingProduct, category: e.target.value })
                        }
                        className="w-full cursor-pointer"
                      >
                        <option value="General">General</option>
                        <option value="Hardware">Hardware</option>
                        <option value="Software">Software</option>
                        <option value="Real Estate">Real Estate</option>
                        <option value="Accessories">Accessories</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="edit-product-description"
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Description for AI Pitch
                    </label>
                    <textarea
                      id="edit-product-description"
                      rows={3}
                      value={editingProduct.description || ""}
                      onChange={(e) =>
                        setEditingProduct({
                          ...editingProduct,
                          description: e.target.value,
                        })
                      }
                      placeholder="Key features and details the AI will explain to callers..."
                      className="min-h-[96px] w-full"
                    />
                  </div>
                </section>

                {/* Card 2: Pricing, Inventory & Media */}
                <section className="agent-card-surface space-y-4 rounded-xl border p-4 shadow-2xs">
                  <div className="flex items-center gap-2.5 border-b border-border/70 pb-2.5">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-primary/25 bg-primary/10 text-primary">
                      <DollarSign className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold leading-snug text-foreground">
                        Pricing, Inventory &amp; Media
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Voice sales pricing, inventory thresholds, and WhatsApp preview images
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-product-price"
                        className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                      >
                        Price (INR ₹) <span className="font-medium text-primary">*</span>
                      </label>
                      <input
                        id="edit-product-price"
                        type="number"
                        min={0}
                        step="any"
                        value={editingProduct.price}
                        onChange={(e) => {
                          setEditingProduct({
                            ...editingProduct,
                            price: Number(e.target.value),
                          });
                          if (editProductErrors["price"]) {
                            setEditProductErrors((prev) => {
                              const copy = { ...prev };
                              delete copy["price"];
                              return copy;
                            });
                          }
                        }}
                        className="w-full"
                        aria-invalid={Boolean(editProductErrors["price"])}
                        aria-describedby={editProductErrors["price"] ? "edit-product-price-error" : undefined}
                      />
                      {editProductErrors["price"] && (
                        <p id="edit-product-price-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                          {editProductErrors["price"]}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="edit-product-stock"
                        className="flex items-center gap-1 text-[13px] font-medium text-foreground"
                      >
                        Available Stock <span className="font-medium text-primary">*</span>
                      </label>
                      <input
                        id="edit-product-stock"
                        type="number"
                        min={0}
                        step={1}
                        value={editingProduct.stock}
                        onChange={(e) => {
                          setEditingProduct({
                            ...editingProduct,
                            stock: Number(e.target.value),
                          });
                          if (editProductErrors["stock"]) {
                            setEditProductErrors((prev) => {
                              const copy = { ...prev };
                              delete copy["stock"];
                              return copy;
                            });
                          }
                        }}
                        className="w-full"
                        aria-invalid={Boolean(editProductErrors["stock"])}
                        aria-describedby={editProductErrors["stock"] ? "edit-product-stock-error" : undefined}
                      />
                      {editProductErrors["stock"] && (
                        <p id="edit-product-stock-error" role="alert" className="text-xs font-medium leading-normal text-destructive">
                          {editProductErrors["stock"]}
                        </p>
                      )}
                    </div>
                  </div>

                  <ProductImageUpload
                    idPrefix="edit-product"
                    imageUrl={editingProduct.imageUrl || ""}
                    onImageUrlChange={(val) =>
                      setEditingProduct({ ...editingProduct, imageUrl: val })
                    }
                    imageFile={editingProductImageFile}
                    onImageFileChange={(file) =>
                      setEditingProductImageFile(file)
                    }
                    helperText="Uploading a file replaces the current image URL for this product."
                  />
                </section>
              </div>

              <div className="agent-footer-surface flex items-center justify-end gap-3 border-t px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setEditProductErrors({});
                  }}
                  className="h-9 rounded-lg border border-border px-4 text-xs font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const nextErrors: Record<string, string> = {};
                    if (!editingProduct.name.trim()) {
                      nextErrors["name"] = "Product / Property name is required.";
                    }
                    if (!editingProduct.sku.trim()) {
                      nextErrors["sku"] = "SKU code is required.";
                    }
                    if (editingProduct.price === undefined || editingProduct.price === null || isNaN(Number(editingProduct.price)) || Number(editingProduct.price) < 0) {
                      nextErrors["price"] = "Valid price is required.";
                    }
                    if (editingProduct.stock === undefined || editingProduct.stock === null || isNaN(Number(editingProduct.stock)) || Number(editingProduct.stock) < 0) {
                      nextErrors["stock"] = "Valid stock quantity is required.";
                    }

                    if (Object.keys(nextErrors).length > 0) {
                      setEditProductErrors(nextErrors);
                      return;
                    }

                    setEditProductErrors({});
                    try {
                      const saved = await companyAgentApi.updateProduct(
                        editingProduct.id,
                        {
                          sku: editingProduct.sku.trim(),
                          name: editingProduct.name.trim(),
                          category: editingProduct.category,
                          priceMinor: Math.round(Number(editingProduct.price) * 100),
                          stock: Number(editingProduct.stock),
                          description: editingProduct.description?.trim() || null,
                          imageUrl: editingProduct.imageUrl?.trim() || null,
                          isActive: editingProduct.isActive,
                          agentId: selectedAgentId || editingProduct.agentId || null,
                          currency: "INR",
                        },
                      );
                      const withImage = editingProductImageFile
                        ? await companyAgentApi.uploadProductImage(editingProduct.id, editingProductImageFile)
                        : saved;
                      const mapped = productFromApi(withImage);
                      setProducts((prev) =>
                        prev.map((product) =>
                          product.id === mapped.id ? mapped : product,
                        ),
                      );
                      setEditingProduct(null);
                      setEditingProductImageFile(null);
                      notify("success", "Product updated");
                    } catch (error) {
                      notify(
                        "error",
                        error instanceof Error
                          ? error.message
                          : "Could not update product",
                      );
                    }
                  }}
                  className="inline-flex h-9 items-center justify-center rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  Save Changes
                </button>
              </div>
            </div>
          )}
        </WorkspacePanel>
      </div>
    </PermissionGate>
  );
}
