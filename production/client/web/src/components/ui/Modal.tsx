"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

export type ModalProps = {
  open: boolean;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  onClose?: () => void;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  panelClassName?: string;
  bodyClassName?: string;
};

export default function Modal({ open, title, subtitle, onClose, children, footer, panelClassName = "", bodyClassName = "" }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    requestAnimationFrame(() => panelRef.current?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose?.();
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ));
      if (!focusable.length) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose, open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-editor-modal="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      className="fixed inset-0 z-[200] flex items-end justify-center p-0 sm:items-center sm:p-6"
    >
      <button type="button" className="absolute inset-0 cursor-default bg-[#05060b]/82 backdrop-blur-md" onClick={onClose} aria-label="Close dialog" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`relative flex max-h-[100dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-[24px] border border-white/10 bg-card text-foreground shadow-[0_36px_120px_rgba(0,0,0,0.65)] outline-none sm:max-h-[92dvh] sm:rounded-[28px] ${panelClassName}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border/70 bg-card px-4 py-3 sm:px-8 sm:py-4">
          <div className="min-w-0">
            <h3 id={titleId} className="text-base font-black tracking-tight text-foreground sm:text-lg">{title}</h3>
            {subtitle ? <p className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/70 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label="Close dialog">
            ✕
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-8 sm:py-5 ${bodyClassName}`}>{children}</div>
        {footer ? <div className="border-t border-border bg-muted/20 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-4">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
