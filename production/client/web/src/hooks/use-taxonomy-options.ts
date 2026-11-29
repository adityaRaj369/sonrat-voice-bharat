"use client";

import { useEffect, useMemo, useState } from "react";
import type { StatusFilterOption } from "@/components/ui/StatusFilterDropdown";
import { listCatalogs, listTerms } from "@/services/adminConsole/taxonomy.service";

type OptionDecor = Partial<
  Pick<StatusFilterOption, "description" | "dotClass" | "textClass">
>;

const EMPTY_DECOR: Record<string, OptionDecor> = {};

function normalize(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

function asLabel(value: unknown, fallback: string) {
  const text = String(value ?? "").trim();
  return text || fallback;
}

function toTitle(value: string) {
  return value.replace(/[_-]+/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export function useTaxonomyOptions(
  catalogKey: string,
  termKey: string,
  fallback: StatusFilterOption[],
  decor: Record<string, OptionDecor> = EMPTY_DECOR,
) {
  const emptyChoice = useMemo(
    () => fallback.filter((option) => option.value === ""),
    [fallback],
  );
  const [options, setOptions] = useState<StatusFilterOption[]>(emptyChoice);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const catalogs = await listCatalogs();
        const catalog = (catalogs || []).find((item) => {
          const key = normalize(item.catalogKey || item.internalId || item.title);
          return key === normalize(catalogKey);
        });
        if (!catalog) {
          if (!cancelled) setOptions(emptyChoice);
          return;
        }

        const catalogId =
          catalog._id || catalog.id || catalog.catalogKey || catalog.internalId;
        const terms = await listTerms(catalogId);
        const term = (terms || []).find((item) => {
          const key = normalize(item.key || item.label);
          return key === normalize(termKey);
        });
        const pairs = term?.pairs || [];
        if (!pairs.length) {
          if (!cancelled) setOptions(emptyChoice);
          return;
        }

        const mapped = pairs
          .map((pair) => {
            const value = String(pair.key ?? "").trim();
            if (!value) return null;
            const fallbackLabel = toTitle(value);
            return {
              value,
              label: asLabel(pair.value, fallbackLabel),
              ...(decor[value] ||
                decor[value.toUpperCase()] ||
                decor[normalize(value)] ||
                {}),
            } satisfies StatusFilterOption;
          })
          .filter(Boolean) as StatusFilterOption[];

        const prefixed = [
          ...emptyChoice,
          ...mapped.filter((option) => option.value !== ""),
        ];
        if (!cancelled) setOptions(prefixed);
      } catch {
        if (!cancelled) setOptions(emptyChoice);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [catalogKey, decor, emptyChoice, termKey]);

  return useMemo(() => options, [options]);
}
