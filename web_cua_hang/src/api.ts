export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !(init.body instanceof File) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  const response = await fetch(`/api/v1/${path.replace(/^\//, "")}`, {
    ...init,
    credentials: "same-origin",
    headers,
  });
  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json") ? await response.json() : null;
  if (!response.ok) {
    throw new ApiError(payload?.message || "Không thể kết nối dịch vụ PCBuild.", response.status, payload?.error);
  }
  return payload as T;
}

export function body(data: unknown): BodyInit {
  return JSON.stringify(data);
}

export async function uploadListingImage(file: File) {
  const response = await fetch("/api/v1/marketplace/images", {
    method: "POST",
    body: file,
    credentials: "same-origin",
    headers: { "content-type": file.type },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(payload?.message || "Không tải được ảnh.", response.status, payload?.error);
  return payload as { id: string; url: string; contentType: string; size: number };
}
