const rawBase = import.meta.env.VITE_API_BASE_URL?.trim() || "";
const isExplicitSameOrigin =
  rawBase === "/" || rawBase.toLowerCase() === "same-origin";
const hasSupabaseEnv = Boolean(
  import.meta.env.VITE_SUPABASE_URL?.trim() &&
    import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
);
const useSameOriginProd = !rawBase && !hasSupabaseEnv && import.meta.env.PROD;

export const djangoApiBaseUrl =
  isExplicitSameOrigin || useSameOriginProd ? "" : rawBase.replace(/\/+$/, "");
export const isDjangoApiConfigured = Boolean(
  djangoApiBaseUrl || isExplicitSameOrigin || useSameOriginProd
);

const TOKEN_STORAGE_KEY = "meddisclose_django_auth";

export function getDjangoAuth() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setDjangoAuth(payload) {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(payload));
}

export function clearDjangoAuth() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

function extractErrorMessage(data, fallbackStatus) {
  if (!data) return `Request failed (${fallbackStatus})`;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data === "string") return data;
  if (typeof data === "object") {
    const messages = [];
    for (const [key, val] of Object.entries(data)) {
      const text = Array.isArray(val) ? val.join(" ") : String(val);
      messages.push(key === "non_field_errors" ? text : `${key}: ${text}`);
    }
    if (messages.length > 0) return messages.join(" | ");
  }
  return `Request failed (${fallbackStatus})`;
}

export async function djangoFetch(path, options = {}) {
  if (!isDjangoApiConfigured) {
    throw new Error("Django API URL (VITE_API_BASE_URL) is not configured.");
  }

  const { auth = false, body, headers = {}, ...rest } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const finalHeaders = { ...headers };

  if (!isFormData && body && !finalHeaders["Content-Type"]) {
    finalHeaders["Content-Type"] = "application/json";
  }

  if (auth) {
    const session = getDjangoAuth();
    if (session?.access) {
      finalHeaders.Authorization = `Bearer ${session.access}`;
    }
  }

  let response;
  try {
    response = await fetch(`${djangoApiBaseUrl}${path}`, {
      ...rest,
      headers: finalHeaders,
      body:
        isFormData || typeof body === "string" || !body
          ? body
          : JSON.stringify(body),
    });
  } catch {
    throw new Error(
      `Cannot connect to backend server${
        djangoApiBaseUrl ? ` at ${djangoApiBaseUrl}` : ""
      }. Please try again or ensure Django is running.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const err = new Error(extractErrorMessage(data, response.status));
    err.status = response.status;
    err.code = data?.code || "";
    err.data = data;
    throw err;
  }

  return data;
}
