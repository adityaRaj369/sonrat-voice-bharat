"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

function useEscape(handler: (event: KeyboardEvent) => void, deps: unknown[] = []) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") handler(event);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

function useLockBodyScroll(isLocked: boolean) {
  useEffect(() => {
    if (!isLocked) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isLocked]);
}

function hasNestedEditorModalOpen() {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector("[data-editor-modal='true']"));
}

type WorkspacePanelProps = {
  isOpen?: boolean;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
  description?: string;
  headerActions?: React.ReactNode;
  widthClass?: string;
  panelClassName?: string;
  contentClassName?: string;
  isEditorPanel?: boolean;
  children?: React.ReactNode;
};

/** SEAM-style right drawer / inline workspace panel. */
export default function WorkspacePanel({
  isOpen,
  onClose,
  title = "Edit",
  subtitle = "Workspace",
  description = "",
  headerActions = null,
  widthClass = "w-[960px]",
  panelClassName,
  contentClassName,
  isEditorPanel: isEditorPanelProp,
  children,
}: WorkspacePanelProps) {
  const isDrawerVariant = typeof isOpen === "boolean";
  const drawerOpen = Boolean(isOpen);
  const panelText = [title, subtitle]
    .filter((value) => typeof value === "string")
    .join(" ")
    .toLowerCase();
  const matchesEditorPanel =
    /\b(create|edit|add|grant|adjust)\b/.test(panelText) ||
    panelText.includes("inline editor");
  const [drawerEditorPanel, setDrawerEditorPanel] = useState(false);
  const isEditorPanel =
    isEditorPanelProp ?? (matchesEditorPanel || (isDrawerVariant && drawerOpen && drawerEditorPanel));
  const editorPanelClass = isEditorPanel ? " dashboard-editor-panel" : "";

  const panelRef = useRef<HTMLDivElement | null>(null);

  useLockBodyScroll(isDrawerVariant && drawerOpen);
  useEscape(
    (event) => {
      if (!isDrawerVariant || !drawerOpen) return;
      if (event.defaultPrevented || hasNestedEditorModalOpen()) return;
      onClose?.();
    },
    [isDrawerVariant, drawerOpen, onClose],
  );

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const node = panelRef.current;
    if (!node) return undefined;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusable = node.querySelector(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    ) as HTMLElement | null;
    focusable?.focus?.();

    return () => previouslyFocused?.focus?.();
  }, [drawerOpen]);

  useEffect(() => {
    if (!isDrawerVariant || !drawerOpen) {
      setDrawerEditorPanel(false);
      return;
    }
    if (matchesEditorPanel) {
      setDrawerEditorPanel(true);
    }
  }, [drawerOpen, isDrawerVariant, matchesEditorPanel]);

  if (!isDrawerVariant) {
    return (
      <section
        className={`rounded-[28px] border border-border bg-card text-card-foreground shadow-[0_15px_45px_rgba(15,23,42,0.08)]${editorPanelClass}`}
      >
        <div className="border-b border-border px-5 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-muted-foreground">
            {subtitle}
          </p>
          <div className="mt-1 flex flex-col gap-1">
            <h2 className="text-lg font-semibold text-card-foreground">{title}</h2>
            {description ? (
              <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        <div className="p-4 sm:p-6">{children}</div>
      </section>
    );
  }

  if (!drawerOpen) return null;

  const panel = (
    <div className="fixed inset-0 z-[220]" role="dialog" aria-modal="true">
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/55 backdrop-blur-[3px]"
        aria-label="Close panel backdrop"
        onClick={() => onClose?.()}
      />
      <div className="absolute inset-y-0 right-0 flex max-w-full">
        <div
          ref={panelRef}
          className={`flex h-full max-w-full flex-col border-l border-border ${panelClassName || "bg-card"} text-card-foreground shadow-2xl ${widthClass} max-lg:!min-w-0 max-sm:!w-screen${editorPanelClass}`}
        >
          <div className={`flex items-start justify-between border-b border-border ${panelClassName || "bg-card"} px-4 py-3 sm:px-6 sm:py-4`}>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
                {subtitle}
              </p>
              <h2 className="mt-1 text-lg font-bold leading-tight text-foreground">
                {title}
              </h2>
              {description ? (
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
              ) : null}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {headerActions}
              <button
                type="button"
                onClick={() => onClose?.()}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40 cursor-pointer"
                aria-label="Close panel"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div
            className={`flex-1 min-h-0 flex flex-col ${contentClassName || (isEditorPanel ? "overflow-hidden" : "overflow-y-auto")} bg-card text-foreground`}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return panel;
  return createPortal(panel, document.body);
}
