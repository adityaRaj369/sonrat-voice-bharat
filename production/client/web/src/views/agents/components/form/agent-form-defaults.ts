import type { ToolName } from "@sonrat/shared";
import {
  Megaphone,
  Headphones,
  MessageSquare,
  Sparkles,
  PhoneCall,
  Calendar,
  UserCheck,
  Package,
  Shield,
  LifeBuoy,
} from "lucide-react";

export type AgentPurposeKey =
  | "sales"
  | "lead_qualification"
  | "support"
  | "orders"
  | "customer_service";

export interface PurposeOption {
  key: AgentPurposeKey;
  title: string;
  badge: string;
  description: string;
  icon: typeof Megaphone;
  recommendedRole: string;
  recommendedObjective: string;
}

export const PURPOSE_OPTIONS: PurposeOption[] = [
  {
    key: "sales",
    title: "Outbound Sales",
    badge: "High Conversion",
    description: "Cold outreach, qualification, objection handling, and booking discovery meetings.",
    icon: Megaphone,
    recommendedRole: "Senior Sales Representative",
    recommendedObjective: "Identify prospect pain points, qualify budget/authority, and book a demonstration call.",
  },
  {
    key: "lead_qualification",
    title: "Lead Qualification",
    badge: "Outbound",
    description: "Qualify interest, budget, authority, timing, and schedule the next step.",
    icon: UserCheck,
    recommendedRole: "Lead Qualification Specialist",
    recommendedObjective: "Qualify prospect fit and intent, record the outcome, and schedule the right next step.",
  },
  {
    key: "support",
    title: "Inbound Customer Support",
    badge: "24/7 Resolution",
    description: "Instant FAQ resolution, complaint triage, order tracking, and warm human handoff.",
    icon: Headphones,
    recommendedRole: "Customer Support Specialist",
    recommendedObjective: "Resolve caller questions quickly, collect ticket details if unresolved, and ensure customer satisfaction.",
  },
  {
    key: "orders",
    title: "Orders & Product Assistant",
    badge: "Inbound Commerce",
    description: "Product discovery, pricing, stock checks, cart management, checkout, and order status.",
    icon: Package,
    recommendedRole: "Product and Order Specialist",
    recommendedObjective: "Help callers find products and safely complete or manage their orders.",
  },
  {
    key: "customer_service",
    title: "Customer Service & Orders",
    badge: "Inbound Combined",
    description: "Handle complaints and tickets while also answering product and order requests.",
    icon: Sparkles,
    recommendedRole: "Customer Service Specialist",
    recommendedObjective: "Resolve support needs and complete product or order tasks in one inbound conversation.",
  },
];

export interface VoiceOption {
  id: string;
  gender: "Female" | "Male" | "Neutral";
  toneTag: string;
  personality: string;
  description: string;
  recommendedFor: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Kore",
    gender: "Female",
    toneTag: "Executive & Calm",
    personality: "Poised, clear, professional",
    description: "Measured enunciation with authoritative presence. Ideal for executive and B2B sales.",
    recommendedFor: "B2B Sales & Financial Services",
  },
  {
    id: "Aoede",
    gender: "Female",
    toneTag: "Warm & Empathetic",
    personality: "Friendly, understanding, natural",
    description: "Pleasant conversational cadence with empathetic warmth. Excels at customer care.",
    recommendedFor: "Support & Customer Service",
  },
  {
    id: "Puck",
    gender: "Male",
    toneTag: "Dynamic & Upbeat",
    personality: "Energetic, engaging, friendly",
    description: "High-energy tone with engaging rhythm. Keeps callers hooked during outbound campaigns.",
    recommendedFor: "Outbound Lead Gen & Retail",
  },
  {
    id: "Fenrir",
    gender: "Male",
    toneTag: "Authoritative & Deep",
    personality: "Baritone, confident, structured",
    description: "Deep, resonant voice commanding immediate trust and credibility.",
    recommendedFor: "Legal, Real Estate & Enterprise",
  },
  {
    id: "Charon",
    gender: "Male",
    toneTag: "Precise & Analytical",
    personality: "Crisp, concise, informative",
    description: "Neutral, articulate enunciation ideal for technical instructions and troubleshooting.",
    recommendedFor: "Technical Support & Healthcare",
  },
];

export interface LanguageOption {
  code: string;
  name: string;
  native: string;
  region: string;
}

export const AVAILABLE_LANGUAGES: LanguageOption[] = [
  { code: "bho", name: "Bhojpuri", native: "भोजपुरी", region: "India" },
  { code: "en", name: "English", native: "English", region: "Global" },
  { code: "hi", name: "Hindi", native: "हिन्दी", region: "India" },
  { code: "es", name: "Spanish", native: "Español", region: "Global" },
  { code: "bn", name: "Bengali", native: "বাংলা", region: "India / BD" },
  { code: "ta", name: "Tamil", native: "தமிழ்", region: "India / SG" },
  { code: "te", name: "Telugu", native: "తెలుగు", region: "India" },
  { code: "mr", name: "Marathi", native: "मराठी", region: "India" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી", region: "India" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", region: "India" },
  { code: "ml", name: "Malayalam", native: "മലയാളം", region: "India" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", region: "India" },
  { code: "fr", name: "French", native: "Français", region: "Global" },
  { code: "ar", name: "Arabic", native: "العربية", region: "MENA" },
  { code: "zh", name: "Chinese", native: "中文", region: "Global" },
];

export const TONE_PRESETS = [
  { label: "Warm & Consultative", desc: "Friendly, attentive, asks open-ended questions" },
  { label: "Professional & Direct", desc: "Respectful, concise, focused on business value" },
  { label: "Empathetic & Patient", desc: "Understanding, reassuring, de-escalating" },
  { label: "High-Energy & Persuasive", desc: "Upbeat, motivational, driving next actions" },
];

export interface ToolCapability {
  name: ToolName;
  label: string;
  category: "call" | "crm" | "support" | "commerce";
  description: string;
  icon: typeof PhoneCall;
}

export const TOOL_CAPABILITIES: ToolCapability[] = [
  {
    name: "end_call",
    label: "Hang up / End call",
    category: "call",
    description: "Gracefully end the conversation with recorded outcome.",
    icon: PhoneCall,
  },
  {
    name: "transfer_to_human",
    label: "Request Human Follow-up",
    category: "call",
    description: "Create an urgent human follow-up request. Live VoiceLink transfer is not currently available.",
    icon: UserCheck,
  },
  {
    name: "get_customer",
    label: "Find Customer",
    category: "crm",
    description: "Look up the caller's customer record and verified details.",
    icon: UserCheck,
  },
  {
    name: "update_customer",
    label: "Update Customer",
    category: "crm",
    description: "Save corrected customer details after confirmation.",
    icon: UserCheck,
  },
  {
    name: "schedule_callback",
    label: "Schedule Callback",
    category: "call",
    description: "Book a callback at a preferred date and time.",
    icon: Calendar,
  },
  {
    name: "get_product",
    label: "Get Product Details",
    category: "commerce",
    description: "Read current product, price, and availability details.",
    icon: Package,
  },
  {
    name: "mark_do_not_call",
    label: "Mark Do Not Call (DNC)",
    category: "call",
    description: "Flag contacts requesting to be removed from future calls.",
    icon: Shield,
  },
  {
    name: "add_to_cart",
    label: "Add Product to Cart",
    category: "commerce",
    description: "Add the caller's selected product and quantity to the active cart.",
    icon: Package,
  },
  {
    name: "remove_from_cart",
    label: "Remove Product from Cart",
    category: "commerce",
    description: "Remove an unwanted product from the active cart.",
    icon: Package,
  },
  {
    name: "get_cart",
    label: "Review Cart",
    category: "commerce",
    description: "Read back cart items and totals before confirmation.",
    icon: Package,
  },
  {
    name: "create_lead",
    label: "Record Qualified Lead",
    category: "crm",
    description: "Capture qualified prospect details directly into CRM.",
    icon: UserCheck,
  },
  {
    name: "cancel_order",
    label: "Cancel Order",
    category: "commerce",
    description: "Cancel an eligible order after explicit customer confirmation.",
    icon: Package,
  },
  {
    name: "record_answer",
    label: "Save Question Response",
    category: "crm",
    description: "Save structured answers to qualification survey questions.",
    icon: UserCheck,
  },
  {
    name: "create_ticket",
    label: "Create Support Ticket",
    category: "support",
    description: "Automatically log caller complaints or requests into support system.",
    icon: LifeBuoy,
  },
  {
    name: "get_ticket",
    label: "Lookup Ticket Status",
    category: "support",
    description: "Check the current status and resolution notes of an existing ticket.",
    icon: LifeBuoy,
  },
  {
    name: "search_products",
    label: "Search Product Catalog",
    category: "commerce",
    description: "Find matching products, check specifications, stock, and pricing.",
    icon: Package,
  },
  {
    name: "confirm_order",
    label: "Confirm Phone Order",
    category: "commerce",
    description: "Finalize purchase after obtaining explicit caller verbal confirmation.",
    icon: Package,
  },
  {
    name: "get_order_status",
    label: "Track Order Status",
    category: "commerce",
    description: "Provide shipping and delivery updates for previous customer orders.",
    icon: Package,
  },
];

