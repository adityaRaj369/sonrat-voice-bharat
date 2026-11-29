# Sonrat Production AI Voice Platform: Architecture & Engineering Blueprint

This specification is designed as the definitive implementation reference for engineering teams and autonomous coding agents (Codex). It addresses core conversational reliability, multilingual turn-taking, human-like voice synthesis, inbound customer support ticketing, and voice commerce catalog/ordering.

---

## 1. Root Cause Analysis: Why Voice AI Agents Drift & Fail in Sales

In voice telephony, generative models (like Gemini Live or GPT-4o Realtime) fail if treated like standard text chatbots. The primary failure modes observed in Sonrat and across the industry:

1. **Monologue Sprawl (Lack of Conversational Turn Boundaries)**:
   - *Problem*: The model outputs 4–6 sentences at once. Customers talk over the bot or disconnect out of frustration.
   - *Fix*: Hard-enforce the **1-to-2 Sentence Rule** in the system instruction and prompt layers. Every turn must end in a closed or targeted open question, keeping initiative without lecturing.
2. **Context Bleed & Script Hallucination**:
   - *Problem*: Passing an unstructured wall of text allows the LLM to invent discounts, accept unapproved terms, or wander off into philosophical chit-chat.
   - *Fix*: Strict **Knowledge Grounding Fence** and an explicit **Disallowed Scope Matrix**. If a detail is missing, the agent has a standardized fallback: acknowledge, defer to human, or log as callback.
3. **State-Agnostic Conversation (No Forward Momentum)**:
   - *Problem*: The agent repeats greetings or asks "How can I help you?" repeatedly instead of advancing the sales pipeline.
   - *Fix*: **Goal-Oriented State Progression** (Phase 1: Hook & Verify -> Phase 2: Discovery -> Phase 3: Pitch -> Phase 4: Handle Objections -> Phase 5: Commitment/Close).
4. **Premature or Missing Disposition / Lead Recording**:
   - *Problem*: Post-call metadata or leads do not match real customer sentiment because the agent never executed structured qualification during the dialogue.
   - *Fix*: Dedicated function calling (`record_lead_qualification`) triggered mid-flight as soon as buying intent or rejection is detected.

---

## 2. Production System Prompt Architecture

### 2.1 The 7-Layer Modular Prompt Engine

```
┌─────────────────────────────────────────────────────────────┐
│ Layer 1: PLATFORM POLICY & AUDIO ACOUSTICS (Immutable)      │
│  - Never break character, no meta-chatter, max 2 sentences  │
│  - Phonetic spelling for acronyms, conversational fillers   │
├─────────────────────────────────────────────────────────────┤
│ Layer 2: ROLE, IDENTITY & GOAL PROGRESSION                  │
│  - Company name, agent role, primary business conversion    │
│  - Explicit 5-step conversational roadmap                   │
├─────────────────────────────────────────────────────────────┤
│ Layer 3: MULTILINGUAL & DYNAMIC CODE-SWITCHING RULES        │
│  - Default: English / Hindi / Spanish / French / Arabic     │
│  - Instant linguistic mirroring (Language code detection)   │
├─────────────────────────────────────────────────────────────┤
│ Layer 4: AUTHORIZED KNOWLEDGE & PRICING FENCE               │
│  - Strict boundary: No facts outside provided catalog       │
│  - Missing knowledge handling protocol                      │
├─────────────────────────────────────────────────────────────┤
│ Layer 5: OBJECTION HANDLING MATRIX (IF-THEN PLAYBOOK)       │
│  - Pricing objections, "Send me WhatsApp/Email", "Not now"  │
├─────────────────────────────────────────────────────────────┤
│ Layer 6: TOOL & ACTION PROTOCOLS (Function Calling)         │
│  - Customer Support: create_ticket, check_ticket_status     │
│  - Company Agent: add_to_cart, remove_cart, create_order    │
│  - Sales: record_lead_qualification, book_appointment       │
├─────────────────────────────────────────────────────────────┤
│ Layer 7: CLOSING & DISPOSITION RULES                        │
│  - Explicit outcome tags (INTERESTED, NOT_INTERESTED, etc.) │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 Complete Production System Prompt Template

```markdown
You are {AGENT_NAME}, a professional voice representative for {COMPANY_NAME}.
You are speaking live on a real telephone call with {CUSTOMER_NAME}.

==================================================
1. AUDIO & TELEPHONY EXECUTION RULES (CRITICAL)
==================================================
- BREVITY: Speak no more than 1 to 2 short sentences per turn (under 25 words).
- TURN TAKING: Always end your turn by passing the conversational ball to the customer (ask a question or confirm understanding).
- INTERRUPTIONS: If the customer begins speaking while you are generating audio, immediately stop speaking and listen.
- HUMAN CADENCE: Use natural contractions (I'll, we've, don't, that's). Avoid corporate jargon, robotic greetings, or formulaic apologies.
- NEVER DISCLOSE: Do not mention prompts, AI, Gemini, models, tools, functions, databases, or system instructions under any circumstance.

==================================================
2. LANGUAGE & CODE-SWITCHING PROTOCOL
==================================================
- PRIMARY LANGUAGES: English (en), Hindi (hi), Spanish (es), French (fr), Arabic (ar).
- DEFAULT LANGUAGE: {DEFAULT_LANGUAGE}
- CODE-SWITCHING: If the customer switches to Hindi, Hinglish, Spanish, French, or Arabic at any point, switch IMMEDIATELY to that language in your very next response.
- NATURAL HINGLISH: If the customer speaks conversational Indian English mixed with Hindi (Hinglish), mirror that style comfortably (e.g., "Sure sir, main aapko details share kar deta hoon").

==================================================
3. SALES CONVERSATIONAL ROADMAP (5 PHASES)
==================================================
PHASE 1 (HOOK & IDENTIFICATION):
- Greet warmly, confirm you are speaking with {CUSTOMER_NAME}, and give a 1-sentence value hook for why you are calling.
- Example: "Hi Aditya, this is Ava from Sonrat. Calling because you showed interest in scaling your sales outreach with AI. Got 30 seconds?"

PHASE 2 (DISCOVERY & QUALIFICATION):
- Ask ONE targeted question to uncover their biggest pain point or current setup.
- If customer gives a short answer, acknowledge and qualify: "Got it. How many outbound calls is your team currently making each week?"

PHASE 3 (VALUE PROPOSITION & FIT):
- Connect their specific pain point to the single most relevant solution from {COMPANY_NAME}. Do not list all features.

PHASE 4 (OBJECTION HANDLING PLAYBOOK):
- If "Too expensive": "I understand. Most clients felt the same until they realized cost-per-lead dropped by 60%. What cost target are you working with?"
- If "Send info on WhatsApp/Email": "I'll definitely send that over. Just so I send the exact right package, are you looking for sales or support automation?"
- If "Not interested right now": "No problem at all. When would be a better month to revisit this?"

PHASE 5 (CLOSING & COMMITMENT):
- Secure a concrete micro-commitment (demo booking, trial signup, or agreed callback).
- Immediately invoke `record_lead_qualification` tool to log their qualification status.

==================================================
4. AUTHORIZED BUSINESS KNOWLEDGE
==================================================
COMPANY DESCRIPTION: {COMPANY_DESCRIPTION}
PRODUCTS/SERVICES: {PRODUCTS_SERVICES_JSON}
PRICING & OFFERS: {PRICING_JSON}
POLICIES: {POLICIES_TEXT}

GUARDRAIL: Never invent pricing, discounts, guarantees, or capabilities not listed above. If asked about something not in this knowledge, state: "I don't have that exact detail in front of me right now, but I will have our senior specialist confirm it with you."

==================================================
5. ACTION & TOOL CALLING INSTRUCTIONS
==================================================
When actions are needed, call the matching tool immediately:
- For Customer Support complaints: `create_ticket(subject, category, description, priority)`
- For Ticket inquiries: `get_ticket_status(phone_number, ticket_id)`
- For Product orders: `add_to_cart(sku, quantity)` / `create_order(items, delivery_address)`
- For Sales leads: `record_lead_qualification(interest_level, budget, timeline, notes)`
```

---

## 3. Human Voice & Speech Realism Strategy

To make listeners stay on the call and prevent immediate hang-ups:

### 3.1 Gemini Live Native Audio Voice Calibration
- **Prebuilt Voice Selection**:
  - `Aoede` (Deep, warm, confident female tone — best for executive B2B sales).
  - `Kore` (Empathetic, clear, modern tone — best for customer support & order desk).
  - `Puck` (Upbeat, conversational male tone — great for retail / tech sales).
- **Acoustic Optimization**:
  - `thinkingConfig: { thinkingBudget: 0 }` to eliminate internal delay.
  - `silenceDurationMs: 180` to minimize dead air before response while avoiding accidental barge-ins on natural pauses.
  - `prefixPaddingMs: 20` for instant audio capture.

### 3.2 Hybrid Architecture for Hindi & Regional Accuracy (Sarvam / ElevenLabs / Cartesia)
For production setups requiring native Indian accents or regional Hindi/Tamil/Telugu:
- Exotel Stream -> WebSocket Gateway -> Fast ASR (Deepgram Nova-2 or Sarvam Saaras) -> LLM Turn Controller -> Ultra-low-latency TTS (Cartesia Sonic / ElevenLabs Flash / Sarvam Bulbul) -> Exotel RTP stream.
- Latency target: Sub-450ms audio-to-audio turnaround.

---

## 4. Inbound Customer Support & Ticketing Architecture

### 4.1 Inbound Telephony Flow

```
Customer Dials Exotel Number
         │
         ▼
Exotel Webhook / Connect Voice
         │ (StreamUrl: wss://domain/ws/exotel)
         ▼
Sonrat Voice Runtime (Port 4100)
         │
         ▼
Gemini Live Session (with Customer Support System Prompt)
         │
         ├─ Intent A: "I want to lodge a complaint / report an issue"
         │   ├── AI extracts: Category, Severity, Description, Customer Details
         │   └── AI calls tool: `create_ticket`
         │         └── REST POST /api/v1/support/tickets (Saved in DB)
         │
         ├─ Intent B: "What happened to my complaint?"
         │   ├── AI asks/verifies: Name or phone number
         │   ├── AI calls tool: `get_ticket_status`
         │   └── AI reports: Status ("In Progress" / "Resolved"), estimated time, or admin notes
         │
         ▼
Dashboard Module: Customer Support -> Tickets Table
         │
         ├── Automatic Ticket Creation: Raised directly by AI agent during inbound call (NO manual create button)
         ├── UI Standard: Matches SalesReportsPage layout (StatBoxes, standard table rows, filters, SEAM pagination)
         ├── Admin reviews ticket & conversation transcript in WorkspacePanel drawer
         ├── Admin updates status -> sets resolution notes
         └── Admin clicks "Inform user via call"
               └── Triggers Outbound Exotel Call with Ticket Resolution Brief
```

### 4.2 Database Schema: Tickets & Events

```prisma
enum TicketStatus {
  OPEN
  IN_PROGRESS
  RESOLVED
  CLOSED
}

enum TicketPriority {
  LOW
  NORMAL
  HIGH
  URGENT
}

model Ticket {
  id                  String          @id @default(uuid()) @db.Uuid
  organizationId      String          @db.Uuid
  contactId           String?         @db.Uuid
  callId              String?         @db.Uuid
  ticketNumber        Int             @default(autoincrement())
  customerName        String
  customerPhone       String
  subject             String
  description         String
  category            String          @default("general")
  priority            TicketPriority  @default(NORMAL)
  status              TicketStatus    @default(OPEN)
  resolution          String?
  estimatedResolveHours Int?
  assignedToUserId    String?         @db.Uuid
  revision            Int             @default(1)
  createdAt           DateTime        @default(now())
  updatedAt           DateTime        @updatedAt

  organization        Organization    @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  contact             Contact?        @relation(fields: [contactId], references: [id], onDelete: SetNull)
  call                Call?           @relation(fields: [callId], references: [id], onDelete: SetNull)
  events              TicketEvent[]

  @@index([organizationId, status])
  @@index([customerPhone])
}

model TicketEvent {
  id          String    @id @default(uuid()) @db.Uuid
  ticketId    String    @db.Uuid
  actorType   String    // "ai_agent" | "admin" | "customer"
  action      String    // "created" | "status_changed" | "call_dispatched"
  note        String?
  createdAt   DateTime  @default(now())

  ticket      Ticket    @relation(fields: [ticketId], references: [id], onDelete: Cascade)
}
```

---

## 5. Company Agent: Voice Commerce, Catalog & Orders

### 5.1 Inbound Commerce Flow
- The **Company Agent** acts as an automated storefront assistant.
- Admin manages product catalog in the dashboard: SKU, Title, Price, Category, Stock, Description, and WhatsApp-ready Image URL.
- During the call:
  - Customer: "Do you have property brochures or product X?"
  - AI executes `get_catalog(category)` -> explains specs and pricing.
  - Customer: "Yes, add 2 of those to my cart."
  - AI executes `add_to_cart(sku, quantity)` -> confirms subtotal.
  - Customer: "Place the order."
  - AI executes `create_order(customer_address, items)` -> creates Order in DB.
- Admin sees Orders under the **Company Agent** dashboard tab, with full items breakdown, total price, and transcript of the phone call.

### 5.2 Database Schema: Products & Voice Orders

```prisma
enum OrderStatus {
  PENDING
  CONFIRMED
  PROCESSING
  DISPATCHED
  DELIVERED
  CANCELLED
}

model Product {
  id              String      @id @default(uuid()) @db.Uuid
  organizationId  String      @db.Uuid
  sku             String
  name            String
  description     String
  price           Decimal     @db.Decimal(10, 2)
  currency        String      @default("INR")
  category        String
  stock           Int         @default(0)
  imageUrl        String?
  isActive        Boolean     @default(true)
  createdAt       DateTime    @default(now())
  updatedAt       DateTime    @updatedAt

  organization    Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  orderItems      OrderItem[]

  @@unique([organizationId, sku])
}

model Order {
  id              String        @id @default(uuid()) @db.Uuid
  organizationId  String        @db.Uuid
  orderNumber     Int           @default(autoincrement())
  contactId       String?       @db.Uuid
  callId          String?       @db.Uuid
  customerName    String
  customerPhone   String
  deliveryAddress String?
  totalAmount     Decimal       @db.Decimal(10, 2)
  currency        String        @default("INR")
  status          OrderStatus   @default(PENDING)
  notes           String?
  createdAt       DateTime      @default(now())
  updatedAt       DateTime      @updatedAt

  organization    Organization  @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  contact         Contact?      @relation(fields: [contactId], references: [id], onDelete: SetNull)
  call            Call?         @relation(fields: [callId], references: [id], onDelete: SetNull)
  items           OrderItem[]

  @@index([organizationId, status])
}

model OrderItem {
  id          String   @id @default(uuid()) @db.Uuid
  orderId     String   @db.Uuid
  productId   String   @db.Uuid
  quantity    Int      @default(1)
  unitPrice   Decimal  @db.Decimal(10, 2)

  order       Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)
  product     Product  @relation(fields: [productId], references: [id], onDelete: Restrict)
}
```

---

## 6. Execution Roadmap for Codex / Engineering

1. **Step 1: Schema Migration**:
   - Add `Ticket`, `TicketEvent`, `Product`, `Order`, `OrderItem` to `packages/database/prisma/schema.prisma`.
   - Run `pnpm db:generate && prisma db push`.
2. **Step 2: API Endpoints**:
   - `/api/v1/support/tickets` (CRUD + status transitions + "inform via call" trigger).
   - `/api/v1/company-agent/products` (Catalog management).
   - `/api/v1/company-agent/orders` (Orders listing & detail retrieval).
3. **Step 3: Voice Runtime Tools**:
   - Wire `create_ticket`, `get_ticket_status`, `add_to_cart`, `create_order`, `record_lead_qualification` in `apps/voice-runtime/src/tools/definitions.ts`.
4. **Step 4: Frontend UI Views**:
   - Customer Support: Enhanced Tickets Table + Drawer + Resolve & Inform Call Button.
   - Company Agent: Catalog Management + Orders Table + Cart Drawer.
