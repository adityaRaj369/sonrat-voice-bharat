// @ts-nocheck
"use client";

import React, { useState } from "react";
import { UserPlus, Mail, Key, Lock, CheckCircle2, X, Eye, EyeOff } from "lucide-react";
import Portal from "@/components/ui/portal";

export default function UserModal({
  modalConfig,
  formData,
  setFormData,
  inviteLink,
  handleApplyChanges,
  closeModal,
  error,
  saving,
}: {
  modalConfig: { type: string | null; userId?: string | null };
  formData: { name: string; email: string; password: string; confirm: string };
  setFormData: React.Dispatch<React.SetStateAction<{ name: string; email: string; password: string; confirm: string }>>;
  inviteLink?: string | null;
  handleApplyChanges: () => void;
  closeModal: () => void;
  error?: string | null;
  saving?: boolean;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const actionButtonPalette =
    modalConfig.type === "create"
      ? "bg-emerald-300 hover:bg-emerald-400 shadow-emerald-200"
      : modalConfig.type === "invite"
        ? "bg-indigo-600 hover:bg-indigo-700 shadow-indigo-200"
      : modalConfig.type === "email"
        ? "bg-indigo-300 hover:bg-indigo-400 shadow-indigo-200"
        : "bg-amber-400 hover:bg-amber-500 shadow-amber-200";

  const passwordMismatch =
    modalConfig.type === "password" &&
    formData.password &&
    formData.confirm &&
    formData.password !== formData.confirm;

  const handleSubmit = () => {
    if (passwordMismatch) return;
    handleApplyChanges();
  };

  if (!modalConfig.type) return null;

  return (
    <Portal>
      <div className="fixed inset-0 z-[9999] flex items-center justify-center p-6 animate-in fade-in duration-200">
        <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={closeModal} />
        <div className="relative w-full max-w-sm bg-card text-foreground rounded-2xl shadow-2xl border border-border overflow-hidden animate-in slide-in-from-bottom-4 duration-300">
        <div className="px-6 py-4 border-b border-border bg-card text-foreground flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-lg ${
                modalConfig.type === "create"
                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : modalConfig.type === "email"
                    ? "bg-primary/10 text-primary"
                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
              }`}
            >
              {modalConfig.type === "create" ? <UserPlus size={18} /> : modalConfig.type === "invite" || modalConfig.type === "email" ? <Mail size={18} /> : <Key size={18} />}
            </div>
            <h3 className="font-semibold text-foreground text-base">
              {modalConfig.type === "create" ? "Create Local User" : modalConfig.type === "invite" ? "Invite User" : modalConfig.type === "email" ? "Update User Email" : "Rotate Password"}
            </h3>
          </div>
          <button onClick={closeModal} className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold leading-5 text-rose-700">
              {error}
            </div>
          ) : null}
          {modalConfig.type === "create" && (
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-foreground/85">User Name</label>
              <div className="relative">
                <Key size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="e.g. John Doe"
                  className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-card text-foreground text-sm text-foreground placeholder:text-slate-400 hover:border-border/80 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                  autoFocus
                />
              </div>
            </div>
          )}

          {(modalConfig.type === "create" || modalConfig.type === "invite" || modalConfig.type === "email") && (
            <div className="space-y-1.5">
              <label className="text-[13px] font-medium text-foreground/85">Email Address</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="email"
                  placeholder="name@seam.io"
                  className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-card text-foreground text-sm text-foreground placeholder:text-slate-400 hover:border-border/80 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  required
                />
              </div>
            </div>
          )}

          {modalConfig.type === "invite" && inviteLink && (
            <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
              <p className="text-xs font-semibold text-primary">Invitation link copied</p>
              <input readOnly value={inviteLink} className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 outline-none" onFocus={(event) => event.currentTarget.select()} />
              <p className="text-xs text-slate-500">Share this link with the invited company email. It expires in 7 days.</p>
            </div>
          )}

          {(modalConfig.type === "create" || modalConfig.type === "password") && (
            <>
              <div className="space-y-1.5">
                <label className="text-[13px] font-medium text-foreground/85">Password</label>
                <div className="relative">
                  <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                  <input
                    type={showPassword ? "text" : "password"}
                    placeholder="Secure password"
                    className="w-full h-11 pl-10 pr-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-card text-foreground text-sm text-foreground placeholder:text-slate-400 hover:border-border/80 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                    value={formData.password}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    required={modalConfig.type === "create"}
                    minLength={8}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
              {modalConfig.type === "password" && (
                <div className="space-y-1.5">
                  <label className="text-[13px] font-medium text-foreground/85">Confirm Password</label>
                  <div className="relative">
                    <CheckCircle2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                    <input
                      type={showConfirm ? "text" : "password"}
                      placeholder="Repeat password"
                      className="w-full h-11 pl-10 pr-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-card text-foreground text-sm text-foreground placeholder:text-slate-400 hover:border-border/80 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary shadow-2xs transition-colors"
                      value={formData.confirm}
                      onChange={(e) => setFormData({ ...formData, confirm: e.target.value })}
                    />
                    <button
                      type="button"
                      aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      onClick={() => setShowConfirm((prev) => !prev)}
                    >
                      {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {passwordMismatch && (
                    <p className="text-xs font-semibold text-rose-500 pl-1">Passwords do not match.</p>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="p-4 bg-slate-50 dark:bg-slate-900/60 border-t border-border flex gap-2.5">
          <button onClick={closeModal} className="flex-1 h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-medium text-sm text-foreground/85 hover:bg-slate-50 dark:hover:bg-slate-700 transition-all shadow-2xs cursor-pointer">
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={passwordMismatch || saving}
            className={`flex-1 h-10 rounded-lg font-medium text-sm text-white bg-primary hover:bg-primary/90 shadow-xs transition-all cursor-pointer ${passwordMismatch ? "opacity-60 cursor-not-allowed" : ""}`}
          >
            {saving ? "Saving…" : modalConfig.type === "create" ? "Create User" : modalConfig.type === "invite" ? "Generate Invite" : "Save Changes"}
          </button>
        </div>
        </div>
      </div>
    </Portal>
  );
}
