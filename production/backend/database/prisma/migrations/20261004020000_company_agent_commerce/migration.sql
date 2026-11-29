CREATE TABLE "CompanyProduct" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "agentId" UUID,
  "sku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'general',
  "description" TEXT,
  "priceMinor" INTEGER NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "stock" INTEGER NOT NULL DEFAULT 0,
  "imageUrl" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CompanyProduct_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CompanyProduct_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CompanyProduct_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CompanyProduct_organizationId_sku_key" ON "CompanyProduct"("organizationId","sku");
CREATE INDEX "CompanyProduct_organizationId_agentId_idx" ON "CompanyProduct"("organizationId","agentId");
CREATE INDEX "CompanyProduct_organizationId_isActive_idx" ON "CompanyProduct"("organizationId","isActive");
CREATE INDEX "CompanyProduct_organizationId_category_idx" ON "CompanyProduct"("organizationId","category");

CREATE TABLE "CompanyOrder" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "agentId" UUID,
  "contactId" UUID,
  "callId" UUID,
  "status" TEXT NOT NULL DEFAULT 'cart',
  "customerName" TEXT,
  "customerPhone" TEXT,
  "deliveryAddress" TEXT,
  "paymentMethod" TEXT,
  "totalMinor" INTEGER NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "notes" TEXT,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "idempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CompanyOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CompanyOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CompanyOrder_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "CompanyOrder_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "CompanyOrder_callId_fkey" FOREIGN KEY ("callId") REFERENCES "Call"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "CompanyOrder_status_check" CHECK ("status" IN ('cart','confirmed','processing','delivered','cancelled'))
);

CREATE UNIQUE INDEX "CompanyOrder_organizationId_idempotencyKey_key" ON "CompanyOrder"("organizationId","idempotencyKey");
CREATE INDEX "CompanyOrder_organizationId_status_createdAt_idx" ON "CompanyOrder"("organizationId","status","createdAt");
CREATE INDEX "CompanyOrder_organizationId_contactId_idx" ON "CompanyOrder"("organizationId","contactId");
CREATE INDEX "CompanyOrder_organizationId_callId_idx" ON "CompanyOrder"("organizationId","callId");
CREATE INDEX "CompanyOrder_organizationId_agentId_idx" ON "CompanyOrder"("organizationId","agentId");

CREATE TABLE "CompanyOrderItem" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "productId" UUID,
  "sku" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "unitMinor" INTEGER NOT NULL DEFAULT 0,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CompanyOrderItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CompanyOrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "CompanyOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CompanyOrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "CompanyProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CompanyOrderItem_orderId_sku_key" ON "CompanyOrderItem"("orderId","sku");
CREATE INDEX "CompanyOrderItem_orderId_idx" ON "CompanyOrderItem"("orderId");
