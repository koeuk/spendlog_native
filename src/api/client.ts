import { supabase } from "@/backend/lib/supabase";

/**
 * Error plumbing for a Supabase backend.
 *
 * The app used to talk to a Laravel API; screens still speak its vocabulary
 * (`422` field errors, `401` dead session, `403` forbidden, `409` conflict).
 * Adapters throw `ApiError` in that shape, and Supabase's own errors —
 * PostgREST (`code` like `23505`, `42501`) and Auth (`status`) — are read into
 * the same shape here, so every form and toast keeps working unchanged.
 */
export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;

  constructor(message: string, status = 400, errors?: Record<string, string[]>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
  }
}

/** A `422` with one message on one field, the way a form wants it. */
export function validationError(field: string, message: string): ApiError {
  return new ApiError(message, 422, { [field]: [message] });
}

const unauthorizedListeners = new Set<() => void>();

/** No bearer to hold any more: Supabase keeps its own session. Kept as a no-op for callers. */
export function setAuthToken(_next: string | null): void {}

export async function getAuthToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

/** Translatable JSON columns are read client-side in the current locale (see backend/lib/i18n). */
export function setApiLocale(_next: string): void {}

/** Fires when the Supabase session ends on its own (refresh token revoked or expired). */
export function onUnauthorized(listener: () => void): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

export function emitUnauthorized(): void {
  for (const listener of unauthorizedListeners) listener();
}

export interface ApiErrorBody {
  message?: string;
  errors?: Record<string, string[]>;
}

export const GENERIC_ERROR_MESSAGE = "Something went wrong.";
export const NETWORK_ERROR_MESSAGE = "Cannot reach the server. Check your connection.";

interface SupabaseLikeError {
  message?: string;
  code?: string;
  status?: number;
  details?: string;
  name?: string;
}

function asObject(error: unknown): SupabaseLikeError | null {
  return error && typeof error === "object" ? (error as SupabaseLikeError) : null;
}

/** PostgREST / Postgres codes read as the HTTP status the screens expect. */
const CODE_STATUS: Record<string, number> = {
  PGRST116: 404, // .single() found nothing
  "42501": 403, // RLS / permission denied
  "23505": 409, // unique violation
  "23503": 409, // still referenced
  "23514": 422, // check constraint
  "22P02": 422, // invalid input syntax
  P0001: 422, // raise exception in a trigger / RPC
};

export function errorStatus(error: unknown): number | null {
  if (error instanceof ApiError) return error.status;
  const e = asObject(error);
  if (!e) return null;
  if (typeof e.status === "number" && e.status > 0) return e.status;
  if (e.code && CODE_STATUS[e.code]) return CODE_STATUS[e.code];
  return null;
}

export function errorBody(error: unknown): ApiErrorBody | null {
  if (error instanceof ApiError) return { message: error.message, errors: error.errors };
  const e = asObject(error);
  return e?.message ? { message: e.message } : null;
}

export function isNetworkError(error: unknown): boolean {
  const e = asObject(error);
  if (!e) return false;
  if (e.name === "AuthRetryableFetchError") return true;
  return /network request failed|failed to fetch|load failed|networkerror/i.test(e.message ?? "");
}

/** Raw database wording a person should never read, mapped to a plain sentence. */
function friendly(error: unknown): string | null {
  const e = asObject(error);
  switch (e?.code) {
    case "42501":
      return "You do not have permission to do that.";
    case "23505":
      return "That already exists.";
    case "23503":
      return "It is still in use and cannot be removed.";
    case "PGRST116":
      return "Not found.";
    default:
      return null;
  }
}

/**
 * The first human-readable message: field errors first, then the message,
 * then a fallback. Fixed strings are English keys so `t()` can translate them.
 */
export function apiErrorMessage(error: unknown, fallback = GENERIC_ERROR_MESSAGE): string {
  if (isNetworkError(error)) return NETWORK_ERROR_MESSAGE;
  const body = errorBody(error);
  if (body?.errors) {
    for (const messages of Object.values(body.errors)) {
      if (messages?.length) return messages[0];
    }
  }
  return friendly(error) ?? body?.message ?? fallback;
}

/** `422` errors keyed by field, first message each, for a form to display inline. */
export function fieldErrors(error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const errors = errorBody(error)?.errors;
  if (errors) {
    for (const [field, messages] of Object.entries(errors)) {
      if (messages?.length) out[field] = messages[0];
    }
  }
  return out;
}
