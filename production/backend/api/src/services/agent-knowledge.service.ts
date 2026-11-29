import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { getConfig } from "@sonrat/config";
import { db } from "@sonrat/database";
import { read as readWorkbook, utils as workbookUtils } from "xlsx";
import {
  agentConfigSchema,
  NotFoundError,
  ValidationError,
  type AgentConfig,
} from "@sonrat/shared";
import { getStorage } from "../lib/storage.js";
import { AuditService } from "./audit.service.js";

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse/lib/pdf-parse.js") as (
  dataBuffer: Buffer,
) => Promise<{ text: string }>;

async function extractTextFromUpload(
  buf: Buffer,
  contentType: string,
  fileName: string,
): Promise<string> {
  const lower = fileName.toLowerCase();
  if (
    contentType.startsWith("text/") ||
    lower.endsWith(".txt") ||
    lower.endsWith(".md") ||
    lower.endsWith(".csv")
  ) {
    return buf.toString("utf8").slice(0, 100_000);
  }
  if (
    lower.endsWith(".xlsx") ||
    lower.endsWith(".xls") ||
    contentType.includes("spreadsheet") ||
    contentType.includes("excel")
  ) {
    const workbook = readWorkbook(buf, { type: "buffer" });
    return workbook.SheetNames.map((sheetName) => {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) return "";
      return `Sheet: ${sheetName}\n${workbookUtils.sheet_to_csv(sheet)}`;
    })
      .join("\n\n")
      .replace(/\s+\n/g, "\n")
      .trim()
      .slice(0, 100_000);
  }
  if (contentType.includes("pdf") || lower.endsWith(".pdf")) {
    const parsed = await pdfParse(buf);
    const text = parsed.text.replace(/\s+/g, " ").trim();
    if (!text) {
      throw new ValidationError("Could not extract readable text from this PDF");
    }
    return text.slice(0, 100_000);
  }
  return "";
}

function documentKnowledgeBlock(fileName: string, extractedText: string) {
  return `From ${fileName}:\n${extractedText.slice(0, 20_000)}`;
}

export class AgentKnowledgeService {
  constructor(private readonly audit = new AuditService()) {}

  async uploadDocument(
    organizationId: string,
    userId: string,
    agentId: string,
    file: { name: string; type: string; data: Buffer },
  ) {
    const config = getConfig();
    if (file.data.byteLength > config.MAX_UPLOAD_BYTES) {
      throw new ValidationError(
        `File exceeds max upload size of ${config.MAX_UPLOAD_BYTES} bytes`,
      );
    }

    const lower = file.name.toLowerCase();
    const allowedExt =
      lower.endsWith(".pdf") ||
      lower.endsWith(".txt") ||
      lower.endsWith(".md") ||
      lower.endsWith(".csv") ||
      lower.endsWith(".xlsx") ||
      lower.endsWith(".xls");
    if (!allowedExt) {
      throw new ValidationError(
        "Only PDF, TXT, MD, CSV, XLS, or XLSX knowledge files are supported",
      );
    }

    const agent = await db.agent.findFirst({
      where: { id: agentId, organizationId, deletedAt: null },
    });
    if (!agent) throw new NotFoundError("Agent");

    const objectKey = `knowledge/${organizationId}/${agentId}/${randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const contentType = file.type || "application/octet-stream";
    const storage = getStorage();
    await storage.putObject({
      key: objectKey,
      body: file.data,
      contentType,
    });

    const extractedText = await extractTextFromUpload(file.data, contentType, file.name);
    const draft = agentConfigSchema.parse(agent.draftConfig ?? {});
    const doc = {
      id: randomUUID(),
      fileName: file.name,
      objectKey,
      contentType,
      extractedText,
      uploadedAt: new Date().toISOString(),
    };
    const nextKnowledge: AgentConfig["knowledge"] = {
      ...draft.knowledge,
      documents: [...(draft.knowledge.documents ?? []), doc],
      additionalKnowledge: [
        ...(draft.knowledge.additionalKnowledge ?? []),
        ...(extractedText ? [documentKnowledgeBlock(file.name, extractedText)] : []),
      ],
    };

    const nextDraft = { ...draft, knowledge: nextKnowledge };
    await db.agent.update({
      where: { id: agentId },
      data: { draftConfig: nextDraft, updatedAt: new Date() },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.knowledge.upload",
      resource: "agent",
      resourceId: agentId,
      metadata: { fileName: file.name, objectKey, chars: extractedText.length },
    });

    return { document: doc, knowledge: nextKnowledge };
  }

  async removeDocument(
    organizationId: string,
    userId: string,
    agentId: string,
    documentId: string,
  ) {
    const agent = await db.agent.findFirst({
      where: { id: agentId, organizationId, deletedAt: null },
    });
    if (!agent) throw new NotFoundError("Agent");
    const draft = agentConfigSchema.parse(agent.draftConfig ?? {});
    const doc = (draft.knowledge.documents ?? []).find((d) => d.id === documentId);
    if (!doc) throw new NotFoundError("Knowledge document");

    const storage = getStorage();
    await storage.deleteObject(doc.objectKey).catch(() => undefined);

    const nextKnowledge = {
      ...draft.knowledge,
      documents: (draft.knowledge.documents ?? []).filter((d) => d.id !== documentId),
      additionalKnowledge: (draft.knowledge.additionalKnowledge ?? []).filter(
        (item) => item !== documentKnowledgeBlock(doc.fileName, doc.extractedText),
      ),
    };
    await db.agent.update({
      where: { id: agentId },
      data: {
        draftConfig: { ...draft, knowledge: nextKnowledge },
        updatedAt: new Date(),
      },
    });

    await this.audit.log({
      organizationId,
      actorUserId: userId,
      action: "agent.knowledge.remove",
      resource: "agent",
      resourceId: agentId,
      metadata: { documentId, fileName: doc.fileName },
    });

    return { knowledge: nextKnowledge };
  }
}
