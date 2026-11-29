import { z } from "zod";

export const companyOrderStatuses = [
  "cart",
  "confirmed",
  "preparing",
  "prepared",
  "processing",
  "out_for_delivery",
  "delivered",
  "cancelled",
] as const;

export const createCompanyProductSchema = z.object({
  agentId: z.string().uuid().optional().nullable(),
  sku: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(120).default("general"),
  description: z.string().trim().max(5000).optional().nullable(),
  priceMinor: z.coerce.number().int().min(0).default(0),
  currency: z.string().trim().length(3).default("INR"),
  stock: z.coerce.number().int().min(0).default(0),
  imageUrl: z.string().url().optional().nullable().or(z.literal("")),
  isActive: z.boolean().default(true),
  metadata: z.record(z.unknown()).default({}),
});

export const updateCompanyProductSchema = createCompanyProductSchema.partial();

export const addOrderItemSchema = z.object({
  productId: z.string().uuid().optional(),
  sku: z.string().trim().min(1).max(120).optional(),
  productName: z.string().trim().optional(),
  name: z.string().trim().optional(),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
});

export const updateCompanyOrderSchema = z.object({
  status: z.enum(companyOrderStatuses).optional(),
  customerName: z.string().trim().max(200).optional().nullable(),
  customerPhone: z.string().trim().max(40).optional().nullable(),
  deliveryAddress: z.string().trim().max(1000).optional().nullable(),
  paymentMethod: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(5000).optional().nullable(),
  metadata: z.record(z.unknown()).optional(),
});

export const createCompanyOrderSchema = updateCompanyOrderSchema.extend({
  agentId: z.string().uuid().optional().nullable(),
  contactId: z.string().uuid().optional().nullable(),
  callId: z.string().uuid().optional().nullable(),
  items: z.array(addOrderItemSchema).default([]),
});
