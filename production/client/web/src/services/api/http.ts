import type { ApiErrorBody } from "@/lib/types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ?? "";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(status: number, body: ApiErrorBody | string) {
    const nestedError =
      typeof body === "object" && body.error && typeof body.error === "object"
        ? (body.error as { message?: unknown; code?: unknown; details?: unknown; issues?: unknown })
        : null;
    const details =
      typeof body === "object"
        ? body.details ?? nestedError?.details ?? (nestedError?.issues ? { issues: nestedError.issues } : undefined)
        : undefined;
    const message =
      typeof body === "string"
        ? body
        : typeof body.message === "string"
          ? body.message
          : typeof nestedError?.message === "string"
            ? nestedError.message
            : `Request failed (${status})`;
    super(validationMessage(details) ? `${message}: ${validationMessage(details)}` : message);
    this.name = "ApiError";
    this.status = status;
    if (typeof body !== "string") {
      this.code =
        typeof body.code === "string"
          ? body.code
          : typeof nestedError?.code === "string"
            ? nestedError.code
            : undefined;
      this.details = details;
    }
  }
}

export function friendlyApiError(error: unknown): string {
  if (!(error instanceof Error)) return "We could not complete that step. Please try again.";
  const message = error.message;
  const normalized = message.toLowerCase();
  if (normalized.includes("calling activation must be enabled") || normalized.includes("calling activation is not configured"))
    return "Live calling is not connected yet. A Sonrat administrator must add the public callback URLs and enable VoiceLink calling.";
  if (normalized.includes("no unallocated calling channels") || normalized.includes("available channels"))
    return "VoiceLink has no calling channel available for this organisation. Purchase or allocate one channel in VoiceLink, then retry onboarding.";
  if (normalized.includes("free plan allows") || normalized.includes("capacity is full"))
    return "VoiceLink’s current plan has reached its channel limit. Upgrade the VoiceLink plan or release an unused channel, then retry onboarding.";
  if (normalized.includes("complete kyc") || normalized.includes("complete verification"))
    return "VoiceLink has not approved this company yet. Finish the verification step, then refresh its status.";
  if (normalized.includes("published agent"))
    return "Choose an AI assistant that has been published. Draft assistants cannot answer live calls.";
  if (normalized.includes("insufficient") || normalized.includes("wallet"))
    return "The VoiceLink wallet does not have enough balance for this purchase. Add funds in VoiceLink and try again.";
  if (normalized.includes("no numbers") || normalized.includes("not found"))
    return "No matching business phone number is available right now. Try another number type or try again later.";
  if (normalized.includes("failed to fetch") || normalized.includes("network"))
    return "Sonrat could not reach the calling service. Check that the local API is running, then try again.";
  if (error instanceof ApiError && error.status >= 500)
    return "VoiceLink could not complete this request. Nothing was charged; try again or contact Sonrat support.";
  return message;
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  headers?: Record<string, string>;
  idempotencyKey?: string;
  signal?: AbortSignal;
  formData?: FormData;
  maxRetries?: number;
};

function validationMessage(details: unknown): string | undefined {
  if (!details || typeof details !== "object") return undefined;
  const value = details as {
    issues?: Array<{ path?: Array<string | number>; message?: string }>;
    fieldErrors?: Record<string, string[]>;
    formErrors?: string[];
  };
  const fields = Object.entries(value.fieldErrors ?? {}).flatMap(([field, messages]) =>
    (messages ?? []).map((message) => `${field}: ${message}`),
  );
  const issues = value.issues?.map(issue => `${issue.path?.join(".") || "Input"}: ${issue.message || "Invalid value"}`) ?? [];
  return [...(value.formErrors ?? []), ...fields, ...issues].filter(Boolean).join("; ") || undefined;
}

function buildUrl(path: string, query?: RequestOptions["query"]) {
  const absolute =
    path.startsWith("http")
      ? path
      : API_BASE
        ? `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`
        : path.startsWith("/")
          ? path
          : `/${path}`;

  // Relative same-origin paths (API proxied by Next) need a base in URL().
  const url =
    absolute.startsWith("http")
      ? new URL(absolute)
      : new URL(
          absolute,
          typeof window !== "undefined"
            ? window.location.origin
            : "http://localhost:3000",
        );

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") continue;
      url.searchParams.set(key, String(value));
    }
  }
  return url.toString();
}

/** In-flight request deduplication map for idempotent GET requests */
const inFlightGetRequests = new Map<string, Promise<any>>();

async function executeFetch<T>(
  targetUrl: string,
  options: RequestOptions,
  bodyInit: BodyInit | undefined,
  headers: Record<string, string>,
): Promise<T> {
  const response = await fetch(targetUrl, {
    method: options.method || "GET",
    cache: "no-store",
    credentials: "include",
    headers,
    body: bodyInit,
    signal: options.signal,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    throw new ApiError(
      response.status,
      isJson ? (payload as ApiErrorBody) : String(payload),
    );
  }

  return payload as T;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const isGet = method === "GET";
  const targetUrl = buildUrl(path, options.query);

  // In-flight request deduplication for concurrent identical GET requests
  if (isGet && !options.signal) {
    const existingPromise = inFlightGetRequests.get(targetUrl);
    if (existingPromise) {
      return existingPromise as Promise<T>;
    }
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...options.headers,
  };

  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    body = options.formData;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const maxRetries = options.maxRetries ?? (isGet ? 2 : 0);

  const runner = async (): Promise<T> => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        if (attempt > 0) {
          // Exponential backoff with light jitter (250ms, 600ms)
          const delay = attempt * 250 + Math.floor(Math.random() * 80);
          await new Promise((res) => setTimeout(res, delay));
        }

        return await executeFetch<T>(targetUrl, options, body, headers);
      } catch (err) {
        lastError = err;
        if (options.signal?.aborted) {
          throw err;
        }

        // Only retry transient 5xx or network fetch failures on idempotent requests
        if (err instanceof ApiError) {
          const isTransientServerError =
            err.status === 500 ||
            err.status === 502 ||
            err.status === 503 ||
            err.status === 504;
          if (!isTransientServerError || !isGet || attempt >= maxRetries) {
            throw err;
          }
        } else if (err instanceof TypeError || (err instanceof Error && err.name === "TypeError")) {
          // Network failure / connection drop
          if (!isGet || attempt >= maxRetries) {
            throw err;
          }
        } else {
          throw err;
        }
      }
    }
    throw lastError;
  };

  if (isGet && !options.signal) {
    const promise = runner().finally(() => {
      inFlightGetRequests.delete(targetUrl);
    });
    inFlightGetRequests.set(targetUrl, promise);
    return promise;
  }

  return runner();
}

export const http = {
  get: <T>(path: string, query?: RequestOptions["query"], signal?: AbortSignal) =>
    apiRequest<T>(path, { method: "GET", query, signal }),
  post: <T>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">,
  ) => apiRequest<T>(path, { method: "POST", body, ...opts }),
  patch: <T>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">,
  ) => apiRequest<T>(path, { method: "PATCH", body, ...opts }),
  put: <T>(
    path: string,
    body?: unknown,
    opts?: Omit<RequestOptions, "method" | "body">,
  ) => apiRequest<T>(path, { method: "PUT", body, ...opts }),
  delete: <T>(path: string, opts?: Omit<RequestOptions, "method">) =>
    apiRequest<T>(path, { method: "DELETE", ...opts }),
  upload: <T>(
    path: string,
    formData: FormData,
    opts?: Omit<RequestOptions, "method" | "formData" | "body">,
  ) => apiRequest<T>(path, { method: "POST", formData, ...opts }),
};
