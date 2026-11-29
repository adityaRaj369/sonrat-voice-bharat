"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";

export type DeleteModalProps = {
  open: boolean;
  row: Record<string, any> | null;
  deleting?: boolean;
  error?: React.ReactNode;
  onConfirm?: () => void;
  onCancel?: () => void;
  title?: string;
  itemName?: string;
  itemKey?: string;
  warningText?: string;
  showRaw?: boolean;
  confirmButtonClass?: string;
};

export default function DeleteModal({
  open,
  row,
  deleting,
  error,
  onConfirm,
  onCancel,
  title = "Delete",
  itemName = "item",
  itemKey = "key",
  warningText = "This action cannot be undone and will remove the item permanently.",
  showRaw = true,
  confirmButtonClass = "bg-rose-600 hover:bg-rose-500 shadow-rose-500/30",
}: DeleteModalProps) {
  useEffect(() => {
    if (!open || !row) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) onCancel?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleting, onCancel, open, row]);

  if (!open || !row) return null;
  if (typeof document === "undefined") return null;

  const key = row[itemKey] || row.key || row.name || row.id || "item";
  const id = row.id || row._id || "—";
  const description = row.description || "—";
  const raw = row.__raw ?? row.raw ?? row;

  return createPortal(
    <div
      data-editor-modal="true"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[500] grid place-items-center bg-slate-900/50 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget) onCancel?.();
      }}
    >
      <div className="max-h-[95vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-border bg-card p-6 sm:p-8 text-foreground shadow-2xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-red-600">
          Delete {itemName}
        </p>
        <h3 className="mt-1 text-xl font-semibold tracking-tight text-foreground">Remove {key}?</h3>
        <p className="mt-1 text-[13px] text-muted-foreground">{warningText}</p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted/30 px-4 py-3 text-xs text-muted-foreground">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Summary
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2">
              <div className="col-span-1">
                <dt className="text-slate-500">Key</dt>
                <dd className="break-all font-semibold text-foreground">{key}</dd>
              </div>
              <div className="col-span-1">
                <dt className="text-slate-500">ID</dt>
                <dd className="break-all font-semibold text-foreground">{id}</dd>
              </div>
              <div className="col-span-1">
                <dt className="text-slate-500">Description</dt>
                <dd className="break-all font-semibold text-foreground">{description}</dd>
              </div>
            </dl>
          </div>

          {showRaw && (
            <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-xs text-muted-foreground">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Data
              </div>
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-border bg-input px-3 py-2 font-mono text-[11px] text-foreground">
                {JSON.stringify(raw, null, 2)}
              </pre>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 rounded-lg border border-border bg-card/60 px-4 text-sm font-medium text-muted-foreground hover:bg-muted/50 hover:text-foreground shadow-2xs transition-colors cursor-pointer"
            disabled={deleting}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className={`h-10 rounded-lg px-4 text-sm font-medium text-white shadow-xs transition-colors cursor-pointer disabled:opacity-50 ${confirmButtonClass}`}
          >
            {deleting ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
