// Talks to the app's API for the ROM bucket. ROM bytes go straight between the browser
// and storage through presigned URLs; the API only lists and signs.
import type { RemoteRom } from "./catalog";

export class RemoteError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "RemoteError";
  }
}

export type Progress = (fraction: number) => void;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store", ...init });
  } catch {
    throw new RemoteError("Can't reach the server. Are you offline?", 0);
  }
  if (response.status === 401) throw new RemoteError("Signed out. Reload to sign in again.", 401);
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new RemoteError(body.error ?? `Server error ${response.status}`, response.status);
  return body;
}

export async function fetchRemoteRoms(): Promise<RemoteRom[]> {
  return (await api<{ roms: RemoteRom[] }>("/api/roms")).roms;
}

/** Uploads a ROM file to the bucket. Returns the name it was stored under. */
export async function uploadRom(file: File, onProgress?: Progress): Promise<string> {
  const { name, uploadUrl } = await api<{ name: string; uploadUrl: string }>("/api/roms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size }),
  });
  // XMLHttpRequest, not fetch: fetch has no upload progress.
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", uploadUrl);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new RemoteError(`Upload failed (storage said ${xhr.status})`, xhr.status));
    xhr.onerror = () =>
      reject(new RemoteError("Upload failed: storage unreachable or CORS not set up (make s3-cors)", 0));
    xhr.send(file);
  });
  onProgress?.(1);
  return name;
}

/** Downloads a ROM from the bucket. */
export async function downloadRom(name: string, onProgress?: Progress): Promise<Uint8Array> {
  const { url } = await api<{ url: string }>(`/api/roms/url?name=${encodeURIComponent(name)}`);
  let response: Response;
  try {
    response = await fetch(url, { mode: "cors", cache: "no-store" });
  } catch {
    throw new RemoteError("Download failed: storage unreachable or CORS not set up (make s3-cors)", 0);
  }
  if (!response.ok || !response.body)
    throw new RemoteError(`Download failed (storage said ${response.status})`, response.status);

  const total = Number(response.headers.get("Content-Length")) || 0;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    if (total) onProgress?.(received / total);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress?.(1);
  return bytes;
}
