-- Additive WhatsApp messaging storage. Existing call/order/ticket data is preserved.
CREATE TABLE "WhatsAppConnection" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'meta_cloud',
  "wabaId" TEXT,
  "phoneNumberId" TEXT NOT NULL,
  "agentId" UUID,
  "displayPhoneNumber" TEXT,
  "encryptedAccessToken" TEXT NOT NULL,
  "webhookVerifyTokenHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "lastHealthCheckAt" TIMESTAMP(3),
  "lastProviderError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppConnection_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WhatsAppConnection_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WhatsAppConnection_organizationId_key" ON "WhatsAppConnection"("organizationId");
CREATE UNIQUE INDEX "WhatsAppConnection_phoneNumberId_key" ON "WhatsAppConnection"("phoneNumberId");
CREATE INDEX "WhatsAppConnection_status_idx" ON "WhatsAppConnection"("status");

CREATE TABLE "WhatsAppConversation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "connectionId" UUID NOT NULL,
  "contactId" UUID,
  "customerPhone" TEXT NOT NULL,
  "assignedAgentId" UUID,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "lastCustomerMessageAt" TIMESTAMP(3),
  "windowExpiresAt" TIMESTAMP(3),
  "optedOutAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppConversation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WhatsAppConversation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WhatsAppConversation_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "WhatsAppConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WhatsAppConversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WhatsAppConversation_organizationId_customerPhone_key" ON "WhatsAppConversation"("organizationId", "customerPhone");
CREATE INDEX "WhatsAppConversation_organizationId_status_updatedAt_idx" ON "WhatsAppConversation"("organizationId", "status", "updatedAt");

CREATE TABLE "WhatsAppMessage" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "conversationId" UUID NOT NULL,
  "direction" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'text',
  "body" TEXT,
  "templateName" TEXT,
  "linkTokenHash" TEXT,
  "providerMessageId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'QUEUED',
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "orderId" UUID,
  "ticketId" UUID,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WhatsAppMessage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "WhatsAppMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "WhatsAppConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WhatsAppMessage_providerMessageId_key" ON "WhatsAppMessage"("providerMessageId");
CREATE INDEX "WhatsAppMessage_organizationId_createdAt_idx" ON "WhatsAppMessage"("organizationId", "createdAt");
CREATE INDEX "WhatsAppMessage_conversationId_createdAt_idx" ON "WhatsAppMessage"("conversationId", "createdAt");
CREATE INDEX "WhatsAppMessage_organizationId_status_idx" ON "WhatsAppMessage"("organizationId", "status");

CREATE TABLE "WhatsAppOptIn" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "phone" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "categories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "consentedAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "evidence" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppOptIn_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WhatsAppOptIn_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WhatsAppOptIn_organizationId_phone_key" ON "WhatsAppOptIn"("organizationId", "phone");
CREATE INDEX "WhatsAppOptIn_organizationId_revokedAt_idx" ON "WhatsAppOptIn"("organizationId", "revokedAt");

CREATE TABLE "WhatsAppTemplate" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "providerId" TEXT,
  "rejectionReason" TEXT,
  "variables" JSONB NOT NULL DEFAULT '[]',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppTemplate_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WhatsAppTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "WhatsAppTemplate_organizationId_name_language_key" ON "WhatsAppTemplate"("organizationId", "name", "language");
CREATE INDEX "WhatsAppTemplate_organizationId_status_idx" ON "WhatsAppTemplate"("organizationId", "status");

-- The selected agent is resolved inside the organization and is not a cross-tenant relation.
