"use client";

import React, { useState } from "react";
import {
  FileText,
  Upload,
  Trash2,
  Plus,
  HelpCircle,
  Package,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import type { AgentConfig, ToolName } from "@sonrat/shared";
import { defaultToolsForPurpose } from "@sonrat/shared";
import { TOOL_CAPABILITIES } from "./agent-form-defaults";

interface StepKnowledgeToolsProps {
  config: AgentConfig;
  onChange: (next: AgentConfig) => void;
  errors: Record<string, string>;
  onUploadDocument?: (file: File) => Promise<void>;
  onRemoveDocument?: (id: string) => Promise<void>;
  isUploading?: boolean;
}

type KnowledgeTabKey = "tools" | "faqs" | "questions" | "docs" | "products";

export function StepKnowledgeTools({
  config,
  onChange,
  errors,
  onUploadDocument,
  onRemoveDocument,
  isUploading,
}: StepKnowledgeToolsProps) {
  const [activeTab, setActiveTab] = useState<KnowledgeTabKey>("tools");
  const allowedTools = new Set((config.general.purposes ?? [config.general.purpose]).flatMap(defaultToolsForPurpose));
  const visibleToolCapabilities = TOOL_CAPABILITIES.filter((tool) =>
    allowedTools.has(tool.name),
  );

  const handleToggleTool = (toolName: ToolName) => {
    if (!allowedTools.has(toolName)) return;
    const isEnabled = config.tools.enabledTools.includes(toolName);
    const nextTools = isEnabled
      ? config.tools.enabledTools.filter((t) => t !== toolName)
      : [...config.tools.enabledTools, toolName];

    onChange({
      ...config,
      tools: {
        ...config.tools,
        enabledTools: nextTools,
      },
    });
  };

  const handleAddFaq = () => {
    onChange({
      ...config,
      knowledge: {
        ...config.knowledge,
        faqs: [...config.knowledge.faqs, { question: "", answer: "" }],
      },
    });
  };

  const handleRemoveFaq = (index: number) => {
    onChange({
      ...config,
      knowledge: {
        ...config.knowledge,
        faqs: config.knowledge.faqs.filter((_, i) => i !== index),
      },
    });
  };

  const handleUpdateFaq = (index: number, key: "question" | "answer", val: string) => {
    const updated = config.knowledge.faqs.map((f, i) =>
      i === index ? { ...f, [key]: val } : f,
    );
    onChange({
      ...config,
      knowledge: {
        ...config.knowledge,
        faqs: updated,
      },
    });
  };

  const handleAddProduct = () => {
    onChange({
      ...config,
      products: [
        ...(config.products || []),
        {
          name: "",
          sku: "",
          category: "",
          description: "",
          features: [],
          benefits: [],
          priceMinor: null,
          currency: "USD",
          pricingNotes: "",
          availability: "in_stock",
          stock: null,
          imageUrl: "",
          isActive: true,
          eligibility: "",
          restrictions: "",
        },
      ],
    });
  };

  const handleRemoveProduct = (index: number) => {
    onChange({
      ...config,
      products: config.products.filter((_, i) => i !== index),
    });
  };

  const handleUpdateProduct = (
    index: number,
    patch: Partial<AgentConfig["products"][number]>,
  ) => {
    const updated = (config.products || []).map((p, i) =>
      i === index ? { ...p, ...patch } : p,
    );
    onChange({
      ...config,
      products: updated,
    });
  };

  const handleAddQuestion = () => {
    const nextKey = `question_${config.questions.length + 1}`;
    onChange({
      ...config,
      questions: [
        ...config.questions,
        {
          key: nextKey,
          question: "",
          answerType: "text",
          choices: [],
          required: false,
          askWhen: "",
          qualificationRule: "",
          sensitive: false,
        },
      ],
    });
  };

  const handleRemoveQuestion = (index: number) => {
    onChange({
      ...config,
      questions: config.questions.filter((_, i) => i !== index),
    });
  };

  const tabs: Array<{ key: KnowledgeTabKey; label: string; count: number }> = [
    { key: "tools", label: "Tool Capabilities", count: config.tools.enabledTools.length },
    { key: "faqs", label: "Domain FAQs", count: config.knowledge.faqs.length },
    { key: "questions", label: "Questions", count: config.questions.length },
    { key: "docs", label: "Documents", count: config.knowledge.documents.length },
    { key: "products", label: "Catalog", count: (config.products || []).length },
  ];

  return (
    <div className="w-full max-w-4xl space-y-5">
      <div className="space-y-1.5">
        <h2 className="text-[18px] font-semibold leading-snug tracking-tight text-foreground">
          Knowledge &amp; Operational Tools
        </h2>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Configure tools, FAQs, questions, files, and catalog items.
        </p>
      </div>

      {/* Subnav Tabs */}
      <div
        role="tablist"
        aria-label="Knowledge and tool sections"
        className="flex flex-wrap items-center gap-1.5 border-b border-border pb-2.5"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              id={`kt-tab-${tab.key}`}
              role="tab"
              type="button"
              aria-selected={isActive}
              aria-controls={`kt-panel-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-ring",
                isActive
                  ? "border-primary bg-[hsl(var(--agent-field))] font-semibold text-foreground"
                  : "agent-pill-surface text-muted-foreground hover:text-foreground",
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                  isActive
                    ? "bg-primary/20 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab: Tool Capabilities */}
      {activeTab === "tools" && (
        <div
          id="kt-panel-tools"
          role="tabpanel"
          aria-labelledby="kt-tab-tools"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {visibleToolCapabilities.map((tool) => {
            const isEnabled = config.tools.enabledTools.includes(tool.name);

            return (
              <button
                key={tool.name}
                type="button"
                role="switch"
                aria-checked={isEnabled}
                onClick={() => handleToggleTool(tool.name)}
                className={cn(
                  "agent-choice-card flex w-full cursor-pointer items-start justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-ring",
                  isEnabled && "agent-choice-selected",
                )}
              >
                <div className="min-w-0">
                  <span className="block text-[13px] font-semibold leading-tight text-foreground">
                    {tool.label}
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-muted-foreground">
                    {tool.description}
                  </span>
                </div>

                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors",
                    isEnabled
                      ? "border-primary bg-primary"
                      : "border-[hsl(var(--agent-field-border))] bg-[hsl(var(--agent-field))]",
                  )}
                >
                  <span
                    className={cn(
                      "h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform",
                      isEnabled ? "translate-x-4" : "translate-x-0",
                    )}
                  />
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Tab: Domain FAQs */}
      {activeTab === "faqs" && (
        <div
          id="kt-panel-faqs"
          role="tabpanel"
          aria-labelledby="kt-tab-faqs"
          className="space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {config.knowledge.faqs.length} item{config.knowledge.faqs.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={handleAddFaq}
              className="agent-pill-surface inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 focus-ring"
            >
              <Plus className="h-3.5 w-3.5 text-primary" /> Add FAQ
            </button>
          </div>

          {config.knowledge.faqs.length === 0 ? (
            <div className="agent-card-surface rounded-xl border border-dashed p-5 text-center">
              <HelpCircle className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
              <p className="text-[13px] font-semibold text-foreground">No FAQs added</p>
              <button
                type="button"
                onClick={handleAddFaq}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 focus-ring"
              >
                <Plus className="h-3.5 w-3.5" /> Add First Question
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {config.knowledge.faqs.map((faq, index) => (
                <div
                  key={index}
                  className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs"
                >
                  <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                    <h3 className="text-[14px] font-semibold text-foreground">
                      FAQ #{index + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleRemoveFaq(index)}
                      aria-label={`Remove FAQ #${index + 1}`}
                      className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:text-destructive focus-ring"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={`faq-question-${index}`}
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Question
                    </label>
                    <Input
                      id={`faq-question-${index}`}
                      value={faq.question}
                      onChange={(e) => handleUpdateFaq(index, "question", e.target.value)}
                      placeholder="e.g. What is your refund policy?"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={`faq-answer-${index}`}
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Answer
                    </label>
                    <Textarea
                      id={`faq-answer-${index}`}
                      rows={2}
                      value={faq.answer}
                      onChange={(e) => handleUpdateFaq(index, "answer", e.target.value)}
                      placeholder="e.g. We offer a full 30-day refund on all annual subscriptions."
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Structured Questions */}
      {activeTab === "questions" && (
        <div
          id="kt-panel-questions"
          role="tabpanel"
          aria-labelledby="kt-tab-questions"
          className="space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {config.questions.length} field{config.questions.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={handleAddQuestion}
              className="agent-pill-surface inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 focus-ring"
            >
              <Plus className="h-3.5 w-3.5 text-primary" /> Add Question
            </button>
          </div>

          {config.questions.length === 0 ? (
            <div className="agent-card-surface rounded-xl border border-dashed p-5 text-center">
              <HelpCircle className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
              <p className="text-[13px] font-semibold text-foreground">
                No qualification questions added
              </p>
              <button
                type="button"
                onClick={handleAddQuestion}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 focus-ring"
              >
                <Plus className="h-3.5 w-3.5" /> Add Qualification Question
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {config.questions.map((q, index) => (
                <div
                  key={index}
                  className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs"
                >
                  <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                    <h3 className="text-[14px] font-semibold text-foreground">
                      Question #{index + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(index)}
                      aria-label={`Remove Question #${index + 1}`}
                      className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:text-destructive focus-ring"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`question-key-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Answer Key
                      </label>
                      <Input
                        id={`question-key-${index}`}
                        value={q.key}
                        onChange={(e) => {
                          const val = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_");
                          const updated = config.questions.map((item, i) =>
                            i === index ? { ...item, key: val } : item,
                          );
                          onChange({ ...config, questions: updated });
                        }}
                        placeholder="e.g. budget, team_size"
                        className="font-mono"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`question-type-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Answer Type
                      </label>
                      <Select
                        id={`question-type-${index}`}
                        value={q.answerType}
                        onChange={(e) => {
                          const updated = config.questions.map((item, i) =>
                            i === index
                              ? {
                                  ...item,
                                  answerType: e.target.value as AgentConfig["questions"][number]["answerType"],
                                }
                              : item,
                          );
                          onChange({ ...config, questions: updated });
                        }}
                      >
                        <option value="text">Text Response</option>
                        <option value="number">Numeric</option>
                        <option value="boolean">Yes / No</option>
                        <option value="choice">Multiple Choice</option>
                        <option value="date">Date / Time</option>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={`question-spoken-${index}`}
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Spoken Question
                    </label>
                    <Input
                      id={`question-spoken-${index}`}
                      value={q.question}
                      onChange={(e) => {
                        const updated = config.questions.map((item, i) =>
                          i === index ? { ...item, question: e.target.value } : item,
                        );
                        onChange({ ...config, questions: updated });
                      }}
                      placeholder="e.g. What is your estimated monthly budget?"
                    />
                  </div>

                  {q.answerType === "choice" && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`question-choices-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Options (comma-separated)
                      </label>
                      <Input
                        id={`question-choices-${index}`}
                        value={q.choices?.join(", ") || ""}
                        onChange={(e) => {
                          const choices = e.target.value
                            .split(",")
                            .map((c) => c.trim())
                            .filter(Boolean);
                          const updated = config.questions.map((item, i) =>
                            i === index ? { ...item, choices } : item,
                          );
                          onChange({ ...config, questions: updated });
                        }}
                        placeholder="e.g. Starter, Growth, Enterprise"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab: Knowledge Documents */}
      {activeTab === "docs" && (
        <div
          id="kt-panel-docs"
          role="tabpanel"
          aria-labelledby="kt-tab-docs"
          className="space-y-3.5"
        >
          <label
            htmlFor="agent-knowledge-upload"
            className="agent-card-surface flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-colors hover:border-primary/60 focus-within:ring-2 focus-within:ring-primary/40"
          >
            <Upload className="mb-2 h-5 w-5 text-primary/80" />
            <span className="text-[13px] font-semibold text-foreground">
              Click or drag files to upload
            </span>
            <span className="mt-1 text-xs text-muted-foreground">
              .pdf, .csv, .txt, .md, .xlsx (max 10 MB)
            </span>
            <input
              id="agent-knowledge-upload"
              type="file"
              className="sr-only"
              accept=".txt,.md,.csv,.xls,.xlsx,.pdf"
              disabled={isUploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onUploadDocument) void onUploadDocument(file);
                e.target.value = "";
              }}
            />
          </label>

          {config.knowledge.documents.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[14px] font-semibold text-foreground">
                Indexed Documents ({config.knowledge.documents.length})
              </h3>
              <div className="agent-card-surface divide-y divide-border/70 rounded-xl border">
                {config.knowledge.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-2 p-3 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <FileText className="h-4 w-4 shrink-0 text-primary" />
                      <span className="truncate font-semibold text-foreground">
                        {doc.fileName}
                      </span>
                      <span className="shrink-0 text-xs font-semibold uppercase text-muted-foreground">
                        {doc.contentType.split("/")[1] || "file"}
                      </span>
                    </div>

                    {onRemoveDocument && (
                      <button
                        type="button"
                        onClick={() => onRemoveDocument(doc.id)}
                        aria-label={`Remove ${doc.fileName}`}
                        className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:text-destructive focus-ring"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab: Catalog Products */}
      {activeTab === "products" && (
        <div
          id="kt-panel-products"
          role="tabpanel"
          aria-labelledby="kt-tab-products"
          className="space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">
              {(config.products || []).length} item{(config.products || []).length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={handleAddProduct}
              className="agent-pill-surface inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 focus-ring"
            >
              <Plus className="h-3.5 w-3.5 text-primary" /> Add Product
            </button>
          </div>

          {(config.products || []).length === 0 ? (
            <div className="agent-card-surface rounded-xl border border-dashed p-5 text-center">
              <Package className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
              <p className="text-[13px] font-semibold text-foreground">No catalog items added</p>
              <button
                type="button"
                onClick={handleAddProduct}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 focus-ring"
              >
                <Plus className="h-3.5 w-3.5" /> Add First Product
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {(config.products || []).map((prod, index) => (
                <div
                  key={index}
                  className="agent-card-surface space-y-3 rounded-xl border p-4 shadow-2xs"
                >
                  <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
                    <h3 className="text-[14px] font-semibold text-foreground">
                      Product #{index + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={() => handleRemoveProduct(index)}
                      aria-label={`Remove Product #${index + 1}`}
                      className="cursor-pointer rounded p-1 text-muted-foreground transition-colors hover:text-destructive focus-ring"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label
                        htmlFor={`product-name-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Name
                      </label>
                      <Input
                        id={`product-name-${index}`}
                        value={prod.name}
                        onChange={(e) => handleUpdateProduct(index, { name: e.target.value })}
                        placeholder="e.g. Enterprise Voice Tier"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`product-currency-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Currency
                      </label>
                      <Input
                        id={`product-currency-${index}`}
                        value={prod.currency || "USD"}
                        onChange={(e) =>
                          handleUpdateProduct(index, {
                            currency: e.target.value.toUpperCase().slice(0, 3),
                          })
                        }
                        placeholder="USD"
                        className="font-mono uppercase"
                        maxLength={3}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor={`product-price-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        Price
                      </label>
                      <Input
                        id={`product-price-${index}`}
                        type="number"
                        step="0.01"
                        value={prod.priceMinor != null ? (prod.priceMinor / 100).toString() : ""}
                        onChange={(e) => {
                          const val =
                            e.target.value === "" ? null : Math.round(Number(e.target.value) * 100);
                          handleUpdateProduct(index, { priceMinor: val });
                        }}
                        placeholder="e.g. 49.99"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor={`product-sku-${index}`}
                        className="block text-[13px] font-medium text-foreground"
                      >
                        SKU
                      </label>
                      <Input
                        id={`product-sku-${index}`}
                        value={prod.sku || ""}
                        onChange={(e) => handleUpdateProduct(index, { sku: e.target.value })}
                        placeholder="e.g. SKU-PRO-01"
                        className="font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor={`product-desc-${index}`}
                      className="block text-[13px] font-medium text-foreground"
                    >
                      Description
                    </label>
                    <Textarea
                      id={`product-desc-${index}`}
                      rows={2}
                      value={prod.description || ""}
                      onChange={(e) => handleUpdateProduct(index, { description: e.target.value })}
                      placeholder="e.g. Comprehensive outbound assistant with CRM sync."
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {Object.keys(errors).some((k) => k.startsWith("questions") || k.startsWith("knowledge")) && (
        <p role="alert" className="text-xs font-medium text-destructive">
          Please check any incomplete question or knowledge entries before saving.
        </p>
      )}
    </div>
  );
}
