"use client";
import { agentPurposes, agentPurposeLabel } from "@/lib/agent-capabilities";

import React, { memo, useEffect } from "react";
import { createPortal } from "react-dom";
import { X, Trash2, AlertTriangle } from "lucide-react";
import type { Agent } from "@/lib/types";

export type AgentNewDeleteModalProps = {
  row: Agent | null;
  deleting?: boolean;
  error?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
};

const AgentNewDeleteModal = memo(function AgentNewDeleteModal({
  row,
  deleting = false,
  error = "",
  onConfirm,
  onCancel,
}: AgentNewDeleteModalProps) {
  useEffect(() => {
    if (!row) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [row]);

  useEffect(() => {
    if (!row) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) onCancel?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleting, onCancel, row]);

  if (!row) return null;

  const summaryFields = [
    { label: "Agent Name", value: row.name || "—" },
    { label: "Purpose", value: agentPurposeLabel(row) },
    { label: "Company", value: String((row.draftConfig as any)?.company?.companyName || "—") },
    { label: "Status", value: row.status || "DRAFT" },
  ];

  return createPortal(
    <div
      data-editor-modal="true"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[500] grid place-items-center bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-100"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel?.();
      }}
    >
      <div className="mx-4 w-full max-w-xl rounded-2xl bg-card border border-border shadow-2xl overflow-hidden text-foreground">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-rose-950/40 text-rose-400 border border-rose-900/40">
              <Trash2 size={20} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.3em] text-rose-500">
                Delete agent
              </p>
              <h3 className="text-lg font-black text-foreground">
                Permanently delete {row.name || "this agent"}?
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="rounded-full p-2 text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-50 cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 border-b border-border px-6 py-5 text-sm text-muted-foreground">
          <p>
            Are you sure you want to delete <span className="font-bold text-foreground">{row.name}</span>? This will remove the agent from your organization. Any campaign assigned to this agent must be updated.
          </p>

          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3">
            <p className="text-[10px] font-black uppercase tracking-[0.3em] text-muted-foreground">
              Agent Overview
            </p>
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
              {summaryFields.map((field) => (
                <div key={field.label}>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">{field.label}</dt>
                  <dd className="font-semibold text-foreground break-words capitalize">{field.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 bg-muted/20 border-t border-border">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="rounded-xl border border-border bg-card/60 px-4 py-2 text-xs font-semibold text-muted-foreground hover:bg-muted/50 hover:text-foreground cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-black text-white shadow-md shadow-rose-500/25 hover:bg-rose-700 disabled:opacity-50 transition-colors flex items-center gap-1.5"
          >
            <Trash2 size={13} />
            {deleting ? "Deleting…" : "Delete Agent"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
});

export default AgentNewDeleteModal;
