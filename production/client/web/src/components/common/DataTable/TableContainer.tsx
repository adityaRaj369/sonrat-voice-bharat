"use client";

import React, { type ReactNode } from "react";
import cx from "@/utils/cx";

export type TableContainerProps = {
  children: ReactNode;
  pagination?: ReactNode;
  className?: string;
};

export default function TableContainer({
  children,
  pagination,
  className,
}: TableContainerProps) {
  return (
    <div className={cx("flex flex-1 min-h-0 flex-col overflow-hidden", className)}>
      <div className="flex-1 min-h-0 overflow-hidden">
        {children}
      </div>
      {pagination ? pagination : null}
    </div>
  );
}
