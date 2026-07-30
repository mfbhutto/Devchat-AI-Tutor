const API_URL = import.meta.env.VITE_API_URL || "http://localhost:3001";
export const TOKEN_KEY = "devchat_token";
export const GUEST_ID_KEY = "devchat_guest_id";

export function getToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function getGuestId() {
  try {
    let id = localStorage.getItem(GUEST_ID_KEY);
    if (!id) {
      id = `guest-${crypto.randomUUID()}`;
      localStorage.setItem(GUEST_ID_KEY, id);
    }
    return id;
  } catch {
    return "guest-shared";
  }
}

export function buildAuthHeaders(extra = {}) {
  const headers = { ...extra };
  const token = getToken();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else {
    headers["X-Guest-Id"] = getGuestId();
  }

  return headers;
}

export async function apiFetch(path, options = {}) {
  const headers = buildAuthHeaders(options.headers || {});

  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const message = data?.error || `Request failed (${res.status})`;
    throw new Error(message);
  }

  return data;
}

export { API_URL };
