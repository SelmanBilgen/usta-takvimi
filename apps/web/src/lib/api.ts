// Accepts "https://api.example.com", "https://api.example.com/" or the full ".../api/v1" form.
const RAW_API_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:4000";
const API_BASE_URL = (/^https?:\/\//i.test(RAW_API_URL) ? RAW_API_URL : `https://${RAW_API_URL}`)
  .replace(/\/+$/, "")
  .replace(/\/api\/v1$/, "") + "/api/v1";

function tokenFor(path: string): string | null {
  if (typeof window === "undefined") return null;
  // Self-service password change and session checks work for whichever account is logged in.
  if (path === "/auth/change-password" || path === "/auth/session") {
    const role = localStorage.getItem("ustatakvimi_account_role");
    const key = role === "admin" || role === "accountant" ? "ustatakvimi_admin_token" : role === "worker" ? "ustatakvimi_worker_token" : role === "customer" ? "ustatakvimi_customer_token" : null;
    return key ? localStorage.getItem(key) : null;
  }
  if (path.startsWith("/admin")) return localStorage.getItem("ustatakvimi_admin_token");
  if (path.startsWith("/worker")) return localStorage.getItem("ustatakvimi_worker_token");
  if (path.startsWith("/customer") || path.startsWith("/requests")) return localStorage.getItem("ustatakvimi_customer_token");
  return null;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const authToken = tokenFor(path);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(typeof FormData !== "undefined" && init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(init.headers ?? {})
    }
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => null);
    throw new Error(errorBody?.message ?? "Request failed");
  }

  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: "GET" }),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, {
      method: "POST",
      body: JSON.stringify(body)
    }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, {
      method: "PUT",
      body: JSON.stringify(body)
    }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, {
      method: "PATCH",
      body: JSON.stringify(body)
    }),
  patchForm: <T>(path: string, body: FormData) =>
    request<T>(path, {
      method: "PATCH",
      body
    }),
  upload: <T>(path: string, body: FormData) =>
    request<T>(path, {
      method: "PUT",
      body
    }),
  postForm: <T>(path: string, body: FormData) =>
    request<T>(path, {
      method: "POST",
      body
    }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  download: async (path: string, filename: string): Promise<void> => {
    const authToken = tokenFor(path);
    const response = await fetch(`${API_BASE_URL}${path}`, {
      headers: authToken ? { Authorization: `Bearer ${authToken}` } : {}
    });
    if (!response.ok) {
      const errorBody = await response.json().catch(() => null);
      throw new Error(errorBody?.message ?? "Dosya indirilemedi");
    }
    const url = URL.createObjectURL(await response.blob());
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }
};
