import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const permissions = [
  "agents.show_menu",
  "campaigns.show_menu",
  "contacts.show_menu",
  "calls.show_menu",
  "analytics.show_menu",
  "support.show_menu",
  "company_agent.show_menu",
  "sales_reports.show_menu",
  "settings.show_menu",
  "adminconsole.show_menu",
  "taxonomy.show_menu",
  "agents.read",
  "agents.write",
  "agents.publish",
  "agents.create",
  "agents.edit",
  "agents.delete",
  "campaigns.read",
  "campaigns.write",
  "campaigns.start",
  "campaigns.pause",
  "campaigns.create",
  "campaigns.edit",
  "campaigns.delete",
  "campaigns.reports.read",
  "campaigns.reports.export",
  "contacts.read",
  "contacts.write",
  "contacts.create",
  "contacts.edit",
  "contacts.delete",
  "calls.read",
  "analytics.read",
  "settings.write",
  "billing.read",
  "phone_numbers.read",
  "phone_numbers.write",
  "leads.read",
  "leads.write",
  "support.read",
  "support.write",
  "support.tickets.read",
  "support.tickets.write",
  "support.tickets.assign",
  "support.tickets.resolve",
  "company_agent.products.read",
  "company_agent.products.write",
  "company_agent.orders.read",
  "company_agent.orders.write",
  "users.read",
  "users.write",
  "user.administer_users",
  "user.administer_roles_permissions",
];

const rolePermissions: Record<string, string[]> = {
  OWNER: permissions,
  ADMIN: permissions.filter((p) => p !== "billing.read"),
  MANAGER: permissions.filter((p) =>
    [
      "agents",
      "campaigns",
      "contacts",
      "calls",
      "analytics",
      "support",
      "company_agent",
      "sales_reports",
      "phone_numbers",
      "leads",
      "settings",
      "users.read",
    ].some((prefix) => p === prefix || p.startsWith(`${prefix}.`)),
  ),
  AGENT_MANAGER: permissions.filter((p) =>
    ["agents", "campaigns", "contacts.read", "calls.read", "analytics.read", "leads.read", "support.read"].some(
      (prefix) => p === prefix || p.startsWith(`${prefix}.`),
    ),
  ),
  ANALYST: permissions.filter((p) => p.endsWith(".read") || p.endsWith(".show_menu")),
  MEMBER: [
    "agents.show_menu",
    "campaigns.show_menu",
    "contacts.show_menu",
    "calls.show_menu",
    "support.show_menu",
    "agents.read",
    "campaigns.read",
    "contacts.read",
    "calls.read",
    "support.read",
    "leads.read",
  ],
};

const defaultTaxonomyCatalogs = [
  {
    title: "Agents",
    description: "Voice agent definitions, purposes, languages, and publish pipeline options",
    catalogKey: "AGENTS",
    terms: [
      {
        label: "Agent Status",
        description: "Lifecycle states for agents",
        key: "AGENT_STATUS",
        pairs: [
          { key: "PUBLISHED", value: "Live / Published", type: "string" },
          { key: "DRAFT", value: "Draft", type: "string" },
          { key: "ARCHIVED", value: "Archived", type: "string" },
        ],
      },
      {
        label: "Agent Purpose",
        description: "Agent operating modes",
        key: "AGENT_PURPOSE",
        pairs: [
          { key: "sales", value: "Sales", type: "string" },
          { key: "support", value: "Support", type: "string" },
          { key: "company_agent", value: "Company Agent", type: "string" },
          { key: "hybrid", value: "Hybrid", type: "string" },
        ],
      },
      {
        label: "Supported Languages",
        description: "Default voice languages for agent configuration",
        key: "SUPPORTED_LANGUAGES",
        pairs: [
          { key: "bho", value: "Bhojpuri", type: "string" },
          { key: "en", value: "English", type: "string" },
          { key: "hi", value: "Hindi", type: "string" },
          { key: "es", value: "Spanish", type: "string" },
          { key: "bn", value: "Bengali", type: "string" },
          { key: "ta", value: "Tamil", type: "string" },
          { key: "te", value: "Telugu", type: "string" },
          { key: "mr", value: "Marathi", type: "string" },
          { key: "gu", value: "Gujarati", type: "string" },
          { key: "kn", value: "Kannada", type: "string" },
          { key: "ml", value: "Malayalam", type: "string" },
          { key: "pa", value: "Punjabi", type: "string" },
          { key: "fr", value: "French", type: "string" },
          { key: "ar", value: "Arabic", type: "string" },
          { key: "zh", value: "Chinese", type: "string" },
        ],
      },
      {
        label: "Response Verbosity",
        description: "Default response length for voice agents",
        key: "RESPONSE_VERBOSITY",
        pairs: [
          { key: "concise", value: "Concise", type: "string" },
          { key: "balanced", value: "Balanced", type: "string" },
          { key: "detailed", value: "Detailed", type: "string" },
        ],
      },
    ],
  },
  {
    title: "Campaigns",
    description: "Outbound sales campaign state, reporting, and lead taxonomy",
    catalogKey: "CAMPAIGNS",
    terms: [
      {
        label: "Call Status",
        description: "Outbound call execution states",
        key: "CALL_STATUS",
        pairs: [
          { key: "COMPLETED", value: "Completed", type: "string" },
          { key: "AI_ACTIVE", value: "Active / In Call", type: "string" },
          { key: "RINGING", value: "Ringing", type: "string" },
          { key: "QUEUED", value: "Queued", type: "string" },
          { key: "NO_ANSWER", value: "No Answer", type: "string" },
          { key: "BUSY", value: "Busy Line", type: "string" },
          { key: "FAILED", value: "Failed", type: "string" },
        ],
      },
      {
        label: "Campaign State",
        description: "Runtime campaign states",
        key: "CAMPAIGN_STATE",
        pairs: [
          { key: "RUNNING", value: "Running / Active", type: "string" },
          { key: "DRAFT", value: "Draft", type: "string" },
          { key: "PAUSED", value: "Paused", type: "string" },
          { key: "COMPLETED", value: "Completed", type: "string" },
          { key: "CANCELLED", value: "Cancelled", type: "string" },
          { key: "FAILED", value: "Failed", type: "string" },
        ],
      },
      {
        label: "Sales Report Outcome Filter",
        description: "Lead report filter groups for sales intelligence",
        key: "SALES_REPORT_OUTCOME",
        pairs: [
          { key: "all", value: "All leads", type: "string" },
          { key: "interested", value: "Interested", type: "string" },
          { key: "not_interested", value: "Not interested", type: "string" },
          { key: "callback", value: "Callback", type: "string" },
          { key: "converted", value: "Converted", type: "string" },
          { key: "unreachable", value: "Unreachable", type: "string" },
          { key: "hung_up", value: "Hung up", type: "string" },
        ],
      },
      {
        label: "Interest Level",
        description: "Evidence-based interest levels",
        key: "INTEREST_LEVEL",
        pairs: [
          { key: "high", value: "High", type: "string" },
          { key: "medium", value: "Medium", type: "string" },
          { key: "low", value: "Low", type: "string" },
          { key: "not_interested", value: "Not Interested", type: "string" },
          { key: "unknown", value: "Unknown", type: "string" },
        ],
      },
      {
        label: "Next Action",
        description: "Recommended follow-up actions",
        key: "NEXT_ACTION",
        pairs: [
          { key: "none", value: "None", type: "string" },
          { key: "callback", value: "Callback", type: "string" },
          { key: "send_information", value: "Send Information", type: "string" },
          { key: "schedule_demo", value: "Schedule Demo/Meeting", type: "string" },
          { key: "human_follow_up", value: "Human Follow-up", type: "string" },
          { key: "send_proposal", value: "Send Proposal", type: "string" },
        ],
      },
    ],
  },
  {
    title: "Customer Support",
    description: "Ticket categories, priorities, and support status options",
    catalogKey: "CUSTOMER_SUPPORT",
    terms: [
      {
        label: "Ticket Status",
        description: "Customer support ticket lifecycle",
        key: "TICKET_STATUS",
        pairs: [
          { key: "new", value: "New", type: "string" },
          { key: "open", value: "Open", type: "string" },
          { key: "pending", value: "Pending", type: "string" },
          { key: "in_progress", value: "In Progress", type: "string" },
          { key: "awaiting_human", value: "Awaiting Human Action", type: "string" },
          { key: "resolved", value: "Resolved", type: "string" },
          { key: "closed", value: "Closed", type: "string" },
        ],
      },
      {
        label: "Ticket Category",
        description: "Customer support issue categories",
        key: "TICKET_CATEGORY",
        pairs: [
          { key: "general", value: "General", type: "string" },
          { key: "billing", value: "Billing", type: "string" },
          { key: "technical", value: "Technical", type: "string" },
          { key: "account", value: "Account", type: "string" },
          { key: "telephony", value: "Telephony", type: "string" },
          { key: "refund", value: "Refund", type: "string" },
          { key: "order", value: "Order", type: "string" },
        ],
      },
      {
        label: "Ticket Priority",
        description: "Support ticket urgency",
        key: "TICKET_PRIORITY",
        pairs: [
          { key: "low", value: "Low", type: "string" },
          { key: "normal", value: "Normal", type: "string" },
          { key: "high", value: "High", type: "string" },
          { key: "urgent", value: "Urgent", type: "string" },
        ],
      },
    ],
  },
  {
    title: "Company Agent",
    description: "Product/order options for inbound company agents",
    catalogKey: "COMPANY_AGENT",
    terms: [
      {
        label: "Order Status",
        description: "Company order lifecycle",
        key: "ORDER_STATUS",
        pairs: [
          { key: "cart", value: "Cart", type: "string" },
          { key: "pending", value: "Pending Confirmation", type: "string" },
          { key: "confirmed", value: "Confirmed", type: "string" },
          { key: "processing", value: "Processing", type: "string" },
          { key: "delivered", value: "Delivered", type: "string" },
          { key: "cancelled", value: "Cancelled", type: "string" },
        ],
      },
      {
        label: "Payment Method",
        description: "Supported payment methods",
        key: "PAYMENT_METHOD",
        pairs: [
          { key: "cash", value: "Cash", type: "string" },
          { key: "upi", value: "UPI", type: "string" },
          { key: "card", value: "Card", type: "string" },
          { key: "cod", value: "Cash on Delivery", type: "string" },
        ],
      },
    ],
  },
];

async function seedOrganizationAccess(organizationId: string) {
  for (const permissionKey of permissions) {
    await prisma.organizationEntitlement.upsert({
      where: { organizationId_permissionKey: { organizationId, permissionKey } },
      update: { enabled: true },
      create: { organizationId, permissionKey, enabled: true },
    });
  }

  for (const [key, allowedPermissions] of Object.entries(rolePermissions)) {
    const role = await prisma.organizationRole.upsert({
      where: { organizationId_key: { organizationId, key } },
      update: {
        name: key,
        isSystem: true,
        isAssignable: key !== "OWNER",
      },
      create: {
        organizationId,
        key,
        name: key,
        description: `${key.replaceAll("_", " ")} access`,
        isSystem: true,
        isAssignable: key !== "OWNER",
      },
    });
    for (const permissionKey of allowedPermissions) {
      await prisma.organizationRolePermission.upsert({
        where: { roleId_permissionKey: { roleId: role.id, permissionKey } },
        update: { allowed: true },
        create: {
          organizationId,
          roleId: role.id,
          permissionKey,
          allowed: true,
        },
      });
    }
  }
}

async function seedTaxonomy(organizationId: string) {
  for (const catalogInput of defaultTaxonomyCatalogs) {
    const catalog = await prisma.taxonomyCatalog.upsert({
      where: {
        organizationId_catalogKey: {
          organizationId,
          catalogKey: catalogInput.catalogKey,
        },
      },
      update: {
        title: catalogInput.title,
        description: catalogInput.description,
        internalId: catalogInput.catalogKey,
      },
      create: {
        organizationId,
        title: catalogInput.title,
        description: catalogInput.description,
        catalogKey: catalogInput.catalogKey,
        internalId: catalogInput.catalogKey,
      },
    });
    for (const termInput of catalogInput.terms) {
      await prisma.taxonomyTerm.upsert({
        where: {
          catalogId_key: {
            catalogId: catalog.id,
            key: termInput.key,
          },
        },
        update: {
          label: termInput.label,
          description: termInput.description,
          pairs: termInput.pairs,
        },
        create: {
          organizationId,
          catalogId: catalog.id,
          label: termInput.label,
          description: termInput.description,
          key: termInput.key,
          pairs: termInput.pairs,
        },
      });
    }
  }
}

async function main() {
  const passwordHash = await bcrypt.hash("Password123!", 12);
  const adminPasswordHash = await bcrypt.hash("Admin123!", 12);

  const demoUser = await prisma.user.upsert({
    where: { email: "demo@sonrat.com" },
    update: {
      platformRole: "NONE",
      emailVerifiedAt: new Date(),
    },
    create: {
      email: "demo@sonrat.com",
      name: "Demo Owner",
      passwordHash,
      platformRole: "NONE",
      emailVerifiedAt: new Date(),
    },
  });

  const platformAdmin = await prisma.user.upsert({
    where: { email: "aditya.raj@sonrat.com" },
    update: {
      passwordHash: adminPasswordHash,
      platformRole: "SUPER_ADMIN",
      emailVerifiedAt: new Date(),
    },
    create: {
      email: "aditya.raj@sonrat.com",
      name: "Aditya Raj",
      passwordHash: adminPasswordHash,
      platformRole: "SUPER_ADMIN",
      emailVerifiedAt: new Date(),
    },
  });

  const platformOrg = await prisma.organization.upsert({
    where: { slug: "sonrat-platform" },
    update: {
      name: "Sonrat Platform",
      timezone: "Asia/Kolkata",
      primaryEmailDomain: "sonrat.com",
      allowedEmailDomains: ["sonrat.com"],
      featureFlags: {
        platform_admin: true,
      },
    },
    create: {
      name: "Sonrat Platform",
      slug: "sonrat-platform",
      timezone: "Asia/Kolkata",
      primaryEmailDomain: "sonrat.com",
      allowedEmailDomains: ["sonrat.com"],
      featureFlags: {
        platform_admin: true,
      },
    },
  });

  const org = await prisma.organization.upsert({
    where: { slug: "sonrat-org" },
    update: {
      name: "Sonrat Organization",
      timezone: "Asia/Kolkata",
      primaryEmailDomain: "sonrat.com",
      allowedEmailDomains: ["sonrat.com"],
      featureFlags: {
        voice_runtime: true,
        campaigns: true,
        inbound_calls: true,
        recordings: true,
        analytics: true,
        human_transfer: true,
      },
    },
    create: {
      name: "Sonrat Organization",
      slug: "sonrat-org",
      timezone: "Asia/Kolkata",
      primaryEmailDomain: "sonrat.com",
      allowedEmailDomains: ["sonrat.com"],
      featureFlags: {
        voice_runtime: true,
        campaigns: true,
        inbound_calls: true,
        recordings: true,
        analytics: true,
        human_transfer: true,
      },
    },
  });

  await prisma.userIdentity.upsert({
    where: {
      provider_providerUserId: {
        provider: "PASSWORD",
        providerUserId: demoUser.email,
      },
    },
    update: { userId: demoUser.id, email: demoUser.email, emailVerified: true },
    create: {
      userId: demoUser.id,
      provider: "PASSWORD",
      providerUserId: demoUser.email,
      email: demoUser.email,
      emailVerified: true,
    },
  });

  await prisma.userIdentity.upsert({
    where: {
      provider_providerUserId: {
        provider: "PASSWORD",
        providerUserId: platformAdmin.email,
      },
    },
    update: { userId: platformAdmin.id, email: platformAdmin.email, emailVerified: true },
    create: {
      userId: platformAdmin.id,
      provider: "PASSWORD",
      providerUserId: platformAdmin.email,
      email: platformAdmin.email,
      emailVerified: true,
    },
  });

  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: org.id,
        userId: demoUser.id,
      },
    },
    update: { role: "OWNER", roleIds: ["OWNER"], isBlocked: false },
    create: {
      organizationId: org.id,
      userId: demoUser.id,
      role: "OWNER",
      roleIds: ["OWNER"],
    },
  });

  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: platformOrg.id,
        userId: platformAdmin.id,
      },
    },
    update: { role: "OWNER", roleIds: ["OWNER"], isBlocked: false },
    create: {
      organizationId: platformOrg.id,
      userId: platformAdmin.id,
      role: "OWNER",
      roleIds: ["OWNER"],
    },
  });

  // Keep the platform administrator attached to the company workspace too.
  // This is the workspace that owns the seeded demo records; the platform
  // console is still separated by the user's SUPER_ADMIN platform role.
  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: {
        organizationId: org.id,
        userId: platformAdmin.id,
      },
    },
    update: { role: "OWNER", roleIds: ["OWNER"], isApproved: true, isBlocked: false },
    create: {
      organizationId: org.id,
      userId: platformAdmin.id,
      role: "OWNER",
      roleIds: ["OWNER"],
      isApproved: true,
      isBlocked: false,
    },
  });

  await seedOrganizationAccess(org.id);
  await seedOrganizationAccess(platformOrg.id);
  await seedTaxonomy(platformOrg.id);

  const draftConfig = {
    general: {
      name: "Ava",
      description: "Outbound sales voice agent",
      role: "Sales Development Representative",
      industry: "SaaS",
      purpose: "sales",
    },
    company: {
      companyName: "Sonrat Organization",
      companyDescription: "AI-powered customer engagement platform",
      website: "https://example.com",
      address: "Bangalore, India",
      contactEmail: "hello@example.com",
      contactPhone: "+919876543210",
      businessHours: [{ day: 1, open: "09:00", close: "18:00" }],
      timezone: "Asia/Kolkata",
      locations: ["Bangalore"],
    },
    products: [
      {
        name: "Sonrat Voice",
        description: "AI voice agents for sales and support",
        features: ["Multilingual", "Realtime"],
        benefits: ["Higher connect rates"],
        priceMinor: 9900,
        currency: "USD",
        pricingNotes: "Starts at $99/month",
        availability: "GA",
        eligibility: "Businesses",
        restrictions: "No medical advice",
      },
    ],
    knowledge: {
      faqs: [
        {
          question: "What is Sonrat?",
          answer: "An AI voice platform for sales and support.",
        },
      ],
      policies: ["Do not share customer data across accounts"],
      supportInformation: ["Support hours 9-6 IST"],
      salesInformation: ["Free trial available"],
      additionalKnowledge: [],
    },
    personality: {
      personality: "Warm and professional",
      tone: "Confident",
      friendliness: 8,
      professionalism: 9,
      verbosity: "concise",
      speakingStyle: "Natural conversational",
    },
    voice: {
      voiceProvider: "gemini",
      voiceId: "Puck",
      voiceGender: "neutral",
      language: "en",
      style: "clear",
      speed: 1,
    },
    languages: {
      supportedLanguages: ["en", "hi"],
      defaultLanguage: "en",
      languageDetection: true,
      languageSwitching: true,
      fallbackLanguage: "en",
    },
    sales: {
      primaryObjective: "Qualify interest and book a demo",
      secondaryObjectives: ["Capture budget range"],
      qualificationQuestions: ["What team size are you supporting?"],
      discoveryQuestions: ["What tools do you use today?"],
      offers: ["14-day trial"],
      objectionHandling: ["Acknowledge cost concerns and explain ROI"],
      closingBehavior: "Ask for a convenient demo time",
      leadQualificationRules: ["Must have buying interest"],
    },
    support: {
      supportWorkflows: ["Identify issue", "Verify account", "Resolve or escalate"],
      escalationRules: ["Escalate billing disputes"],
      humanHandoffRules: ["Transfer on explicit request"],
      prohibitedAnswers: ["Never invent refund approvals"],
      issueCategories: ["Billing", "Technical"],
    },
    safety: {
      prohibitedTopics: ["Politics", "Medical diagnosis"],
      unsupportedClaims: ["Guaranteed revenue increase"],
      privacyBehavior: "Never read back full payment card numbers",
      sensitiveInformationRules: ["Do not store OTPs in notes"],
      escalationRequirements: ["Legal requests"],
    },
    callBehavior: {
      greeting: "Hi, this is Ava from Sonrat Organization. Do you have a quick minute?",
      interruptionHandling: "Stop speaking immediately and listen.",
      silenceBehavior: "Ask a brief clarifying question after 5 seconds.",
      closing: "Thanks for your time. Have a great day.",
      maximumCallDurationSeconds: 600,
      callbackBehavior: "Offer callback in business hours",
      callEndRules: ["Objective complete", "Customer requests end"],
    },
    tools: {
      enabledTools: [
        "get_customer",
        "create_lead",
        "schedule_callback",
        "transfer_to_human",
        "end_call",
      ],
    },
  };

  let agent = await prisma.agent.findFirst({
    where: { organizationId: org.id, name: "Ava" },
  });

  if (!agent) {
    agent = await prisma.agent.create({
      data: {
        organizationId: org.id,
        name: "Ava",
        description: "Demo sales agent",
        status: "PUBLISHED",
        draftConfig,
      },
    });

    const version = await prisma.agentVersion.create({
      data: {
        organizationId: org.id,
        agentId: agent.id,
        versionNumber: 1,
        status: "ACTIVE",
        config: draftConfig,
        systemPrompt: "Seeded prompt placeholder",
        publishedAt: new Date(),
      },
    });

    await prisma.agent.update({
      where: { id: agent.id },
      data: { activeVersionId: version.id },
    });
  }

  const phone = await prisma.phoneNumber.upsert({
    where: {
      organizationId_e164: {
        organizationId: org.id,
        e164: "+919513886363",
      },
    },
    update: {
      displayName: "VoiceLink (09513886363)",
      provider: "voicelink",
      inboundAgentId: agent.id,
    },
    create: {
      organizationId: org.id,
      e164: "+919513886363",
      displayName: "VoiceLink (09513886363)",
      inboundAgentId: agent.id,
      provider: "voicelink",
    },
  });

  const contacts = [
    {
      name: "Nitesh Kumar",
      rawPhone: "9334977407",
      normalizedPhone: "+919334977407",
      countryCode: "IN",
      tags: ["demo", "lead"],
      source: "seed",
    },
    {
      name: "Aditya Raj",
      rawPhone: "9661048610",
      normalizedPhone: "+919661048610",
      countryCode: "IN",
      tags: ["demo", "lead"],
      source: "seed",
    },
    {
      name: "Riya Sharma",
      rawPhone: "+919811112222",
      normalizedPhone: "+919811112222",
      countryCode: "IN",
      email: "riya@example.com",
      company: "Northwind",
      tags: ["inbound"],
      source: "seed",
    },
    {
      name: "Alex Johnson",
      rawPhone: "+14155550123",
      normalizedPhone: "+14155550123",
      countryCode: "US",
      email: "alex@example.com",
      company: "Contoso",
      tags: ["outbound"],
      source: "seed",
    },
  ];

  for (const c of contacts) {
    await prisma.contact.upsert({
      where: {
        organizationId_normalizedPhone: {
          organizationId: org.id,
          normalizedPhone: c.normalizedPhone,
        },
      },
      update: {
        name: c.name,
        rawPhone: c.rawPhone,
        countryCode: c.countryCode,
        tags: c.tags,
      },
      create: {
        organizationId: org.id,
        ...c,
      },
    });
  }

  let campaign = await prisma.campaign.findFirst({
    where: { organizationId: org.id, name: "Q1 Demo Outreach" },
  });

  if (!campaign) {
    const version = await prisma.agentVersion.findFirst({
      where: { agentId: agent.id, status: "ACTIVE" },
    });

    campaign = await prisma.campaign.create({
      data: {
        organizationId: org.id,
        name: "Q1 Demo Outreach",
        description: "Seeded demo campaign",
        agentId: agent.id,
        agentVersionId: version?.id,
        phoneNumberId: phone.id,
        status: "DRAFT",
        objective: "Book product demos",
        salesInstructions: "Be concise and helpful",
        timezone: "Asia/Kolkata",
      },
    });
  }

  const allContacts = await prisma.contact.findMany({
    where: { organizationId: org.id },
  });

  for (const contact of allContacts) {
    await prisma.campaignContact.upsert({
      where: {
        campaignId_contactId: {
          campaignId: campaign.id,
          contactId: contact.id,
        },
      },
      update: {},
      create: {
        campaignId: campaign.id,
        contactId: contact.id,
      },
    });
  }

  const PIZZAS = [
    {
      sku: "PIZZA-MARG-01",
      name: "Margherita Classic Pizza",
      category: "Classic Veg",
      priceMinor: 29900,
      stock: 50,
      imageUrl: "https://images.unsplash.com/photo-1604382355076-af4b0eb60143?w=600&auto=format&fit=crop&q=80",
      description: "Classic Italian hand-tossed crust topped with rich San Marzano tomato sauce, fresh mozzarella cheese, and aromatic sweet basil leaves.",
    },
    {
      sku: "PIZZA-FARM-02",
      name: "Farmhouse Fresh Veggie Pizza",
      category: "Classic Veg",
      priceMinor: 39900,
      stock: 45,
      imageUrl: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80",
      description: "Loaded with crunchy green capsicum, juicy ripe tomatoes, sweet golden corn, and earthy sliced mushrooms on herb mozzarella.",
    },
    {
      sku: "PIZZA-DBLCHEESE-03",
      name: "Double Cheese Margherita Pizza",
      category: "Classic Veg",
      priceMinor: 36900,
      stock: 40,
      imageUrl: "https://images.unsplash.com/photo-1574071318508-1cdbab80d002?w=600&auto=format&fit=crop&q=80",
      description: "Extra thick layer of molten golden mozzarella cheese baked to gooey bubbly perfection over signature marinara and herb crust.",
    },
    {
      sku: "PIZZA-PANEER-04",
      name: "Paneer Tikka Supreme Pizza",
      category: "Gourmet Veg",
      priceMinor: 44900,
      stock: 35,
      imageUrl: "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=600&auto=format&fit=crop&q=80",
      description: "Tandoori marinated spicy cottage cheese paneer cubes, roasted red peppers, crisp onions, and refreshing mint mayo drizzle.",
    },
    {
      sku: "PIZZA-MEXVEG-05",
      name: "Spicy Mexican Fiesta Veg Pizza",
      category: "Gourmet Veg",
      priceMinor: 42900,
      stock: 30,
      imageUrl: "https://images.unsplash.com/photo-1593560708920-61dd98c46a4e?w=600&auto=format&fit=crop&q=80",
      description: "Zesty Mexican herb salsa sauce, sliced pickled jalapenos, spicy red paprika, black olives, onions, and melted cheddar-mozzarella blend.",
    },
    {
      sku: "PIZZA-TRUFFLE-06",
      name: "Truffle Mushroom & Spinach Pizza",
      category: "Gourmet Veg",
      priceMinor: 49900,
      stock: 25,
      imageUrl: "https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?w=600&auto=format&fit=crop&q=80",
      description: "Gourmet white garlic cream sauce, sautéed forest mushrooms, baby spinach, aged parmesan shavings, and black truffle oil drizzle.",
    },
    {
      sku: "PIZZA-PEPP-07",
      name: "Pepperoni Feast Pizza",
      category: "Classic Non-Veg",
      priceMinor: 52900,
      stock: 40,
      imageUrl: "https://images.unsplash.com/photo-1628840042765-356cda07504e?w=600&auto=format&fit=crop&q=80",
      description: "Crispy cupped pepperoni slices layered generously over bubbly mozzarella cheese, Italian oregano, and slow-simmered tomato sauce.",
    },
    {
      sku: "PIZZA-BBQCHK-08",
      name: "Smoked BBQ Chicken Pizza",
      category: "Classic Non-Veg",
      priceMinor: 47900,
      stock: 35,
      imageUrl: "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=600&auto=format&fit=crop&q=80",
      description: "Slow-smoked tender chicken breast tossed in sweet and tangy hickory BBQ sauce with caramelised red onions and coriander.",
    },
    {
      sku: "PIZZA-CHKGOLD-09",
      name: "Chicken Golden Delight Pizza",
      category: "Classic Non-Veg",
      priceMinor: 46900,
      stock: 35,
      imageUrl: "https://images.unsplash.com/photo-1590947132387-155cc02f3212?w=600&auto=format&fit=crop&q=80",
      description: "Double seasoned barbecue chicken, herbed juicy chicken meatballs, and golden sweet corn on melted mozzarella cheese.",
    },
    {
      sku: "PIZZA-PERICHK-10",
      name: "Fiery Peri-Peri Chicken Pizza",
      category: "Specialty Non-Veg",
      priceMinor: 49900,
      stock: 30,
      imageUrl: "https://images.unsplash.com/photo-1588315029754-2dd089d39a1a?w=600&auto=format&fit=crop&q=80",
      description: "Spicy bird's eye peri-peri marinated chicken breast, sliced spicy jalapenos, red paprika, and a creamy garlic mayo swirl.",
    },
    {
      sku: "PIZZA-BUTTERCHK-11",
      name: "Butter Chicken Makhani Pizza",
      category: "Specialty Non-Veg",
      priceMinor: 51900,
      stock: 25,
      imageUrl: "https://images.unsplash.com/photo-1600028068383-ea11a7a101f3?w=600&auto=format&fit=crop&q=80",
      description: "Rich creamy makhani butter gravy base, tandoori roasted chicken tikka cubes, fragrant kasuri methi, and molten mozzarella.",
    },
    {
      sku: "PIZZA-MEATOVER-12",
      name: "Meat Lovers Supreme Pizza",
      category: "Specialty Non-Veg",
      priceMinor: 57900,
      stock: 20,
      imageUrl: "https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=600&auto=format&fit=crop&q=80",
      description: "The ultimate carnivore feast: crispy pepperoni, spiced sausage crumble, grilled herb chicken breast, and smoky bacon bits.",
    },
    {
      sku: "PIZZA-BURRATA-13",
      name: "Artisanal Burrata & Pesto Pizza",
      category: "Artisanal Thin Crust",
      priceMinor: 54900,
      stock: 20,
      imageUrl: "https://images.unsplash.com/photo-1528137871618-79d2761e3fd5?w=600&auto=format&fit=crop&q=80",
      description: "Wood-fired artisanal thin crust with whole creamy Italian Burrata ball, Genovese basil pesto, and blistered sweet cherry tomatoes.",
    },
    {
      sku: "PIZZA-4CHEESE-14",
      name: "Quattro Formaggi (Four Cheese) Pizza",
      category: "Artisanal Thin Crust",
      priceMinor: 52900,
      stock: 25,
      imageUrl: "https://images.unsplash.com/photo-1541745537411-b8046dc6d66c?w=600&auto=format&fit=crop&q=80",
      description: "Decadent four-cheese blend: rich mozzarella, aged parmesan, gorgonzola blue cheese, and creamy melted fontina cheese.",
    },
    {
      sku: "SIDE-GBREAD-15",
      name: "Cheesy Stuffed Garlic Breadsticks",
      category: "Sides & Desserts",
      priceMinor: 17900,
      stock: 60,
      imageUrl: "https://images.unsplash.com/photo-1619895092538-128341789043?w=600&auto=format&fit=crop&q=80",
      description: "Golden-baked crispy breadsticks loaded with gooey melted mozzarella cheese, garlic herb butter, and spicy jalapenos.",
    },
    {
      sku: "SIDE-LAVA-16",
      name: "Molten Choco Lava Cake",
      category: "Sides & Desserts",
      priceMinor: 12900,
      stock: 50,
      imageUrl: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?w=600&auto=format&fit=crop&q=80",
      description: "Warm chocolate sponge cake filled with luscious liquid molten dark chocolate that oozes with every bite.",
    },
  ];

  for (const p of PIZZAS) {
    await prisma.companyProduct.upsert({
      where: {
        organizationId_sku: {
          organizationId: org.id,
          sku: p.sku,
        },
      },
      update: {
        name: p.name,
        category: p.category,
        priceMinor: p.priceMinor,
        stock: p.stock,
        imageUrl: p.imageUrl,
        description: p.description,
        isActive: true,
      },
      create: {
        organizationId: org.id,
        sku: p.sku,
        name: p.name,
        category: p.category,
        priceMinor: p.priceMinor,
        stock: p.stock,
        imageUrl: p.imageUrl,
        description: p.description,
        isActive: true,
      },
    });
  }

  console.log("Seed complete");
  console.log("Company login: demo@sonrat.com / Password123!");
  console.log("Platform admin login: aditya.raj@sonrat.com / Admin123!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
