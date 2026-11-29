"use client";

import React, { useCallback, useEffect, useRef, useState, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { EllipsisVertical } from "lucide-react";
import cx from "@/utils/cx";

export type DataTableActionItem = {
  label: string;
  icon?: ComponentType<{ size?: number; className?: string }>;
  onClick?: (event: React.MouseEvent) => void;
  danger?: boolean;
  disabled?: boolean;
};

export type DataTableActionMenuProps = {
  items: (DataTableActionItem | false | null | undefined)[];
  triggerClassName?: string;
  menuWidth?: number;
  align?: "left" | "right";
  "aria-label"?: string;
};

export default function DataTableActionMenu({
  items = [],
  triggerClassName,
  menuWidth = 180,
  align = "right",
  "aria-label": ariaLabel = "Row actions",
}: DataTableActionMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const validItems = items.filter(Boolean) as DataTableActionItem[];

  const closeMenu = useCallback(() => {
    setIsOpen(false);
  }, []);

  const openMenu = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (isOpen) {
        closeMenu();
        return;
      }

      const rect = triggerRef.current?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
      const viewportWidth = typeof window !== "undefined" ? window.innerWidth : menuWidth + 16;
      const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 600;

      let left: number;
      if (align === "left") {
        left = Math.max(8, Math.min(rect.left, viewportWidth - menuWidth - 8));
      } else {
        left = Math.max(8, Math.min(rect.right - menuWidth, viewportWidth - menuWidth - 8));
      }

      // Check if menu would overflow bottom
      const estimatedHeight = validItems.length * 36 + 12;
      let top = rect.bottom + 6;
      if (top + estimatedHeight > viewportHeight - 16 && rect.top > estimatedHeight + 16) {
        top = rect.top - estimatedHeight - 6;
      }

      setPosition({ top, left });
      setIsOpen(true);
    },
    [align, closeMenu, isOpen, menuWidth, validItems.length],
  );

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDownAway = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest?.('[data-datatable-actions-menu="true"]') ||
        target?.closest?.('[data-datatable-actions-trigger="true"]')
      ) {
        return;
      }
      closeMenu();
    };

    window.addEventListener("pointerdown", handlePointerDownAway);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("scroll", closeMenu, true);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDownAway);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, [closeMenu, isOpen]);

  if (validItems.length === 0) {
    return null;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        data-datatable-actions-trigger="true"
        className={cx(
          "inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors cursor-pointer sm:h-7 sm:w-7",
          triggerClassName,
        )}
        onClick={openMenu}
      >
        <EllipsisVertical size={16} />
      </button>

      {isOpen && position && typeof document !== "undefined" &&
        createPortal(
          <div
            data-datatable-actions-menu="true"
            className="fixed z-[9999] rounded-xl border border-border bg-card p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
            style={{ top: `${position.top}px`, left: `${position.left}px`, width: `${menuWidth}px` }}
          >
            {validItems.map((item, idx) => {
              const Icon = item.icon;
              return (
                <button
                  key={`${item.label}-${idx}`}
                  type="button"
                  disabled={item.disabled}
                  className={cx(
                    "flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] font-semibold transition-colors disabled:opacity-50 cursor-pointer sm:min-h-0 sm:px-2.5 sm:py-1.5",
                    item.danger
                      ? "text-rose-500 hover:bg-rose-500/10 hover:text-rose-400"
                      : "text-foreground hover:bg-muted/60 hover:text-foreground",
                  )}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    closeMenu();
                    item.onClick?.(event);
                  }}
                >
                  {Icon && <Icon size={13} className={item.danger ? "text-rose-500" : "text-muted-foreground"} />}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
