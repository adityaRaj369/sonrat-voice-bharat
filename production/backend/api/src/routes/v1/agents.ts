import { Hono } from "hono";
import type { Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import {
  paginationSchema,
  createAgentSchema,
  updateAgentSectionSchema,
  saveAgentDraftSchema,
} from "@sonrat/shared";
import { z } from "zod";
import type { AppVariables } from "../../lib/crypto.js";
import { authMiddleware, requirePerm } from "../../middleware/auth.js";
import { tenantMiddleware, getOrgId, getUserId } from "../../middleware/tenant.js";
import { idempotencyMiddleware } from "../../middleware/idempotency.js";
import { AgentService } from "../../services/agent.service.js";
import { AgentKnowledgeService } from "../../services/agent-knowledge.service.js";

const agents = new Hono<{ Variables: AppVariables }>();
const service = new AgentService();
const knowledge = new AgentKnowledgeService();

agents.use("*", authMiddleware, tenantMiddleware);

agents.get(
  "/",
  requirePerm("agents.read"),
  zValidator("query", paginationSchema.extend({ search: z.string().optional() })),
  async (c) => {
    const q = c.req.valid("query");
    const page = await service.list(getOrgId(c), {
      cursor: q.cursor,
      limit: q.limit,
      search: q.search,
    });
    return c.json(page);
  },
);

agents.post(
  "/",
  requirePerm("agents.write"),
  idempotencyMiddleware(),
  zValidator("json", createAgentSchema),
  async (c) => {
    const agent = await service.create(getOrgId(c), getUserId(c), c.req.valid("json"));
    return c.json(agent, 201);
  },
);

agents.get("/:id", requirePerm("agents.read"), async (c) => {
  const agent = await service.get(getOrgId(c), c.req.param("id")!);
  return c.json(agent);
});

agents.post(
  "/drafts",
  requirePerm("agents.write"),
  idempotencyMiddleware(),
  zValidator("json", saveAgentDraftSchema),
  async (c) => {
    return c.json(
      await service.saveDraft(getOrgId(c), getUserId(c), null, c.req.valid("json")),
      201,
    );
  },
);

agents.put(
  "/:id/draft",
  requirePerm("agents.write"),
  zValidator("json", saveAgentDraftSchema),
  async (c) => {
    return c.json(
      await service.saveDraft(
        getOrgId(c),
        getUserId(c),
        c.req.param("id"),
        c.req.valid("json"),
      ),
    );
  },
);

agents.post(
  "/:id/clone",
  requirePerm("agents.write"),
  idempotencyMiddleware(),
  async (c) => {
    return c.json(
      await service.clone(getOrgId(c), getUserId(c), c.req.param("id")!),
      201,
    );
  },
);

agents.post("/:id/knowledge/documents", requirePerm("agents.write"), async (c) => {
  const body = await c.req.parseBody();
  const file = body["file"];
  if (!file || typeof file === "string") {
    return c.json(
      { error: { code: "VALIDATION_ERROR", message: "file is required" } },
      400,
    );
  }
  const data = Buffer.from(await file.arrayBuffer());
  const result = await knowledge.uploadDocument(
    getOrgId(c),
    getUserId(c),
    c.req.param("id")!,
    { name: file.name, type: file.type, data },
  );
  return c.json(result, 201);
});

agents.delete(
  "/:id/knowledge/documents/:documentId",
  requirePerm("agents.write"),
  async (c) => {
    const result = await knowledge.removeDocument(
      getOrgId(c),
      getUserId(c),
      c.req.param("id")!,
      c.req.param("documentId")!,
    );
    return c.json(result);
  },
);

agents.patch(
  "/:id",
  requirePerm("agents.write"),
  zValidator(
    "json",
    z.object({
      name: z.string().min(1).max(120).optional(),
      description: z.string().max(10000).optional().nullable(),
    }),
  ),
  async (c) => {
    const agent = await service.update(
      getOrgId(c),
      getUserId(c),
      c.req.param("id")!,
      c.req.valid("json"),
    );
    return c.json(agent);
  },
);

agents.patch(
  "/:id/sections",
  requirePerm("agents.write"),
  zValidator("json", updateAgentSectionSchema),
  async (c) => {
    const agent = await service.patchSection(
      getOrgId(c),
      getUserId(c),
      c.req.param("id")!,
      c.req.valid("json"),
    );
    return c.json(agent);
  },
);

agents.patch(
  "/:id/sections/:section",
  requirePerm("agents.write"),
  zValidator("json", z.object({ data: z.unknown() })),
  async (c) => {
    const agent = await service.patchSection(
      getOrgId(c),
      getUserId(c),
      c.req.param("id")!,
      {
        section: c.req.param("section"),
        data: c.req.valid("json").data,
      },
    );
    return c.json(agent);
  },
);

agents.post("/:id/validate", requirePerm("agents.write"), async (c) => {
  const result = await service.validate(getOrgId(c), c.req.param("id")!);
  if (result.valid) {
    return c.json({ valid: true, errors: [], warnings: [] });
  }
  const flat = result.errors as {
    formErrors?: string[];
    fieldErrors?: Record<string, string[]>;
  };
  const errors = [
    ...(flat.formErrors || []).map((message) => ({ message })),
    ...Object.entries(flat.fieldErrors || {}).flatMap(([path, messages]) =>
      (messages || []).map((message) => ({ path, message })),
    ),
  ];
  return c.json({ valid: false, errors, warnings: [] });
});

agents.post(
  "/:id/publish",
  requirePerm("agents.publish"),
  idempotencyMiddleware(),
  async (c) => {
    const result = await service.publish(getOrgId(c), getUserId(c), c.req.param("id")!);
    return c.json(result.agent);
  },
);

agents.get("/:id/versions", requirePerm("agents.read"), async (c) => {
  const versions = await service.versions(getOrgId(c), c.req.param("id")!);
  return c.json({ items: versions });
});

agents.post(
  "/:id/test",
  requirePerm("agents.write"),
  zValidator(
    "json",
    z.object({
      customerName: z.string().optional(),
      message: z.string().optional(),
      language: z.string().optional(),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json");
    const result = await service.test(getOrgId(c), c.req.param("id")!, body);
    return c.json({
      reply: result.reply ?? `Configuration validated. Send a message for a real AI text preview. Live actions require a voice call.`,
      language: body.language || result.preview.languages[0] || "en",
      tools: result.preview.tools.map((name) => ({ name })),
      versionNumber: undefined,
      preview: result.preview,
      ok: result.ok,
    });
  },
);

agents.delete("/:id", requirePerm("agents.write"), async (c) => {
  await service.archive(getOrgId(c), getUserId(c), c.req.param("id")!);
  return c.json({ ok: true });
});

export default agents;
