/**
 * Resolves the environment badge (label + colors) shown in the sidebar/header.
 */
export function resolveEnvironmentBadge(envFromProp?: string | null) {
  const fromProp = String(envFromProp || "").trim().toLowerCase();
  const source = fromProp;

  if (source === "integration" || source === "dev" || source === "development") {
    return {
      label: "DEV",
      wrapperClass: "border-emerald-600 bg-emerald-50",
      textClass: "text-emerald-700",
    };
  }

  if (source === "qa" || source === "test") {
    return {
      label: "QA",
      wrapperClass: "border-orange-600 bg-orange-50",
      textClass: "text-orange-700",
    };
  }

  if (source === "prod" || source === "production" || source === "master") {
    return {
      label: "PROD",
      wrapperClass: "border-rose-600 bg-rose-50",
      textClass: "text-rose-700",
    };
  }

  return {
    label: "ENV",
    wrapperClass: "border-slate-500 bg-slate-50",
    textClass: "text-slate-700",
  };
}
