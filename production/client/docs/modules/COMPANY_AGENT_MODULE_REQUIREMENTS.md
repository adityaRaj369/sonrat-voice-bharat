# Company Agent Module Requirements

**Source review date:** 16 November 2026  
**Scope:** Current frontend and paired backend source, reviewed read-only. No backend code changed.

## Company Agent Module

- **Purpose:** Operate the commerce data used by company/order AI agents: product catalogue, orders created through voice/other workflows, and linked customer, call, WhatsApp, and agent evidence.
- **Contents:** One route-level workspace (`/company-agent`) with tabs for Orders and Products; searchable/filterable lists; order and product detail drawers; create/edit/delete actions; product image upload; order confirmation/cancellation; connected call transcript and WhatsApp context where available.
- **Displayed Information:** Orders display generated order number, customer name/phone, delivery address, items, total, lifecycle status, payment method, call reference/duration, timestamps, and conversation evidence. Products display image, SKU, name, category, price, stock, description, agent association, and active state.

### Forms and Fields

| Field | Type | Select Options | Purpose / Information Displayed |
|---|---|---|---|
| Active workspace tab | Tab | Orders; Products | Chooses operational data area. |
| Search | Text | — | Finds orders/products by backend-supported search fields. |
| Order status | Dropdown | Pending/cart; Confirmed; Processing; Delivered; Cancelled | Filters and updates lifecycle state. UI maps Pending to backend `cart`. |
| Agent | Dropdown | Loaded agents | Filters/associates commerce records with an agent. |
| Customer name | Text | — | Order recipient identity. |
| Customer phone | Text | — | Customer contact/voice-order reference. |
| Delivery address | Text area | — | Fulfilment destination. |
| Payment method | Text/select UI context | Cash on Delivery; UPI/Payment Link; Net Banking shown in UI | Payment collection/reference information. |
| Order notes | Text area | — | Internal fulfilment or customer notes. |
| Order items | Repeating line items | Product/SKU, quantity | Items in cart/order; server calculates/maintains order data. |
| Product name | Text | — | Catalogue display and spoken product context. |
| SKU | Text | — | Product identifier used by order operations. |
| Category | Text | — | Product classification/filter context. |
| Price | Currency amount | — | Major-unit display of server `priceMinor`. |
| Currency | Text/code | — | Currency for product/order amount. |
| Stock | Integer | — | Available inventory count. |
| Product description | Text area | — | Product information for agents and humans. |
| Product image | File upload | Image file | Visual catalogue image stored against product. |
| Active | Checkbox/switch | On/Off | Makes a product available or unavailable. |

### AI Agent Usage

- **Does an AI agent use this module?** Yes. Company/order-capable agents can use product and order data through purpose-permitted runtime tools such as product search, cart actions, order confirmation, cancellation, and order-status lookup.
- **What does it use?** Product name/SKU/description/price/stock and order/customer/delivery/payment state. It uses this information to answer catalogue questions, form carts, confirm voice orders after verbal confirmation, and report order status.
- **What do users provide?** Authorised product catalogue records, inventory, pricing, images, fulfilment/customer details, and internal notes. Users should keep price, stock, and fulfilment data accurate and should not store card credentials in notes.
- **Does current usage match intended purpose?** Yes at the data/API level: the Company Agent service is used by runtime tool services. Actual payment capture, stock reservation, delivery-provider integration, and external order fulfilment require separate verification; this module does not prove them.
- **Human purpose:** Commerce and operations staff maintain catalogue/order state, resolve fulfilment exceptions, and inspect call/WhatsApp evidence.

## Subpages

### Orders

- **Purpose:** Monitor and manage orders handled or assisted by company agents.
- **Contents:** Order table, status/search/agent filters, order drawer, customer/contact and call evidence, order item view, status updates, confirmation, cancellation, and deletion.
- **Forms and Fields:** Customer name/phone, address, payment method, notes, items/quantities, and status. Status is `cart`, `confirmed`, `processing`, `delivered`, or `cancelled` in the API; UI presents `cart` as Pending.
- **Human / AI Usage:** Humans fulfil and correct orders. Runtime tools use the same order records for customer assistance and explicit order confirmation.
- **Backend:** `companyAgent.listOrders`, `getOrder`, `createOrder`, `updateOrder`, `addItem`, `removeItem`, `confirmOrder`, `cancelOrder`, `removeOrder`; **keywords:** order lifecycle, cart, line items, confirmation, cancellation, audit.

### Products

- **Purpose:** Maintain the product catalogue available to company/order agents.
- **Contents:** Product list, search/agent/active filters, product create/edit drawer, active status, image upload, and delete action.
- **Forms and Fields:** Name, SKU, category, description, price, currency, stock, optional agent association, active flag, image file.
- **Human / AI Usage:** Humans maintain sellable catalogue facts. AI uses current permitted product data for discovery, availability, pricing, and order operations.
- **Backend:** `companyAgent.listProducts`, `createProduct`, `updateProduct`, `uploadProductImage`, `removeProduct`; **keywords:** catalogue, inventory, storage, agent association, audit.

## Backend

| API / Backend Function | Purpose |
|---|---|
| `GET /api/v1/company-agent/products` | List products; cursor, search, agent, active filters. |
| `POST /products` | Create product; idempotent. |
| `PATCH /products/:id` | Update product. |
| `POST /products/:id/image` | Upload product image. |
| `DELETE /products/:id` | Remove product. |
| `GET /orders` / `GET /orders/:id` | List/read orders and linked records. |
| `POST /orders` / `PATCH /orders/:id` | Create/update order. |
| `DELETE /orders/:id` | Remove order. |
| `POST /orders/:id/items` / `DELETE /orders/:id/items/:sku` | Add/remove order item. |
| `POST /orders/:id/confirm` | Confirm order with caller/customer details. |
| `POST /orders/:id/cancel` | Cancel order with reason. |
| `CompanyAgentService` | Commerce persistence, lifecycle, product image/storage, audit. |

## Requirement Alignment Gaps and Decisions

| ID | Observation / decision needed |
|---|---|
| COMPANY-01 | UI status “Pending” maps to backend `cart`; adopt one clear customer-facing name and document lifecycle semantics. |
| COMPANY-02 | Confirm whether price/stock updates reserve inventory or merely display/edit a value; no reservation guarantee is established by this UI review. |
| COMPANY-03 | The module shows payment method labels, but payment authorisation/capture is not proven by the inspected source. |
| COMPANY-04 | Define order deletion/retention and audit requirements for customer/financial records. |
| COMPANY-05 | Define source-of-truth and conflict handling when voice tools, WhatsApp, and human operations update one order concurrently. |

## Source Inventory

- Client: `web/src/views/company-agent/CompanyAgentPage.tsx`, `web/src/services/api/company-agent.ts`.
- Backend reviewed read-only: `api/src/routes/v1/company-agent.ts`, `api/src/services/company-agent.service.ts`, `api/src/services/tool.service.ts`.

## Current Behavior and Evidence Detail

### Orders: lifecycle, AI use, and evidence

| Information / control | Verified current behavior | Actual limitation / risk |
|---|---|---|
| Order state | API states are `cart`, `confirmed`, `processing`, `delivered`, `cancelled`; UI maps `cart` to Pending. | Mixed vocabulary obscures whether “Pending” is an unpaid cart, an awaiting confirmation, or an approved fulfilment order. |
| Order creation | Backend creates order, then adds each requested item. If a later item fails, it deletes the newly created order. | This protects multi-item create, but order edits, payment, external fulfilment and inventory processes are separate concerns. |
| Item addition | Only active-cart orders can change. Product match is exact SKU/name first, then partial search; multiple partial matches force caller clarification. Quantity is checked against current stock and order totals are recalculated. | Stock is checked before item write; this source review does not establish a transaction/reservation that prevents concurrent oversell. |
| Confirmation | Confirmation endpoint accepts customer name/phone, address, payment method and notes. | It confirms an order record; it is not proof of payment authorisation, payment capture, shipment, or stock decrement. |
| Cancellation | Cancellation endpoint accepts an optional reason. | Return-to-stock/refund/external marketplace side effects were not verified. |
| Call/contact linkage | Orders can carry agent, contact and call IDs; UI shows call reference/duration and transcript-style evidence where retrieved. | Link presence is not proof that every value was captured or consented to during that call. |
| WhatsApp notification | Create/update triggers `whatsappService.notifyOrder` asynchronously and catches/logs failures. | API success does not prove customer notification delivery; notification failure does not roll back order persistence. |
| Deletion | Product and order deletes use database delete endpoints and audit a before snapshot. | They are not soft-archive routes; retention, reconciliation and audit-read access require an explicit policy. |

### Products: lifecycle and access

| Information / control | Verified current behavior | Actual limitation / risk |
|---|---|---|
| Product list | Server supports cursor, search by name/SKU/category, agent filter and `activeOnly`. When an agent ID is supplied, global (`agentId=null`) products are included. | A product displayed for an agent is not necessarily exclusively owned by it. |
| Active flag | List defaults to active-only unless query explicitly supplies false. Runtime product matching also requires active products. | UI must clearly distinguish hidden/inactive records from deleted records. |
| Image upload | Server accepts JPEG, PNG or WebP; server-configurable max bytes; stores object key and returns a signed URL when storage supports it. It best-effort removes prior storage object after update. | UI must not promise a fixed maximum unless it matches environment configuration. Orphan cleanup/error behavior is not guaranteed if storage fails partway. |
| Pricing | Product `priceMinor` is stored in minor units; UI converts to a major-unit decimal. | Currency rounding/locale/tax/discount rules are not represented in this module. |

### AI input and output traceability

| Information | Intended AI use | Verified current use |
|---|---|---|
| Active products, SKU, category, description | Find appropriate products and explain catalogue | Company-agent product service is used by tool services; product matching is active-only. |
| Price and stock | Give current commerce information and validate requested quantity | Add-item code snapshots product unit price and checks current stock. |
| Cart/order items | Build/modify a caller's prospective order | Runtime/service supports cart creation and item add/remove; only cart is mutable. |
| Customer/order details | Confirm a voice order and support fulfilment | Confirm endpoint persists provided identity/address/payment method/notes. |
| Order status | Answer status requests | Read/list APIs expose lifecycle state. |
| UI order/transcript views | Human review | No source evidence that an AI reads the dashboard table or learns from it. |
