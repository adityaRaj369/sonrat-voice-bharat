import { z } from "zod";
export const ticketStatuses = ["new", "open", "in_progress", "awaiting_human", "pending", "resolved", "closed"] as const;
export const ticketPriorities = ["low", "normal", "high", "urgent"] as const;
export const ticketSeverities = ["low", "normal", "high", "critical"] as const;
export const followUpStatuses = ["not_required", "requested", "authorized", "pending", "completed", "cancelled"] as const;
export const createTicketSchema = z.object({
  subject: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(10000),
  category: z.string().trim().min(1).max(100).default("general"),
  subcategory: z.string().trim().max(100).optional().nullable(),
  priority: z.enum(ticketPriorities).default("normal"),
  severity: z.enum(ticketSeverities).default("normal"),
  expectedResolution: z.string().trim().max(5000).optional().nullable(),
  aiSummary: z.string().trim().max(5000).optional().nullable(),
  transcriptSnapshot: z.array(z.object({ role: z.string(), content: z.string(), language: z.string().optional().nullable(), at: z.string().optional().nullable() })).default([]),
  complaintAt: z.string().datetime().optional().nullable(),
  followUpRequired: z.boolean().default(false),
  contactId: z.string().uuid().optional().nullable(),
  callId: z.string().uuid().optional().nullable(),
});

export const supportTicketListSchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
  search: z.string().trim().max(200).optional(),
  status: z.enum(ticketStatuses).optional(),
  category: z.string().trim().max(100).optional(),
});
export const updateTicketSchema = createTicketSchema
  .pick({ subject: true, description: true, category: true, subcategory: true, priority: true, severity: true, expectedResolution: true, aiSummary: true, followUpRequired: true })
  .partial()
  .extend({
    expectedRevision: z.number().int().positive(),
    status: z.enum(ticketStatuses).optional(),
    assigneeUserId: z.string().uuid().nullable().optional(),
    resolution: z.string().max(10000).nullable().optional(),
    dueAt: z.string().datetime().nullable().optional(),
    comment: z.string().trim().min(1).max(10000).optional(),
  });

export const authorizeFollowUpSchema = z.object({
  action: z.string().trim().min(1).max(500),
  notes: z.string().trim().max(5000).optional().nullable(),
  scheduledAt: z.string().datetime().optional().nullable(),
});

export const updateFollowUpSchema = z.object({
  status: z.enum(["pending", "completed", "cancelled"]),
  notes: z.string().trim().max(5000).optional().nullable(),
});
