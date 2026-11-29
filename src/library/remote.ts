// Talks to the app's API for the ROM bucket. ROM bytes go straight between the browser
// and storage through presigned URLs; the API only lists and signs.
import type { RemoteRom } from "./catalog";

export class RemoteError extends Error {
  /** HTTP status, or 0 for network failures (offline, unreachable, CORS). */
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RemoteError";
    this.status = status;
  }
}

export type Progress = (fraction: number) => void;

const RETRIES = 2;

/** Retries network-level failures (status 0: dropped connection, flaky Wi-Fi), never HTTP errors. */
async function withRetry<T>(attempt: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt();
    } catch (error) {
      if (!(error instanceof RemoteError) || error.status !== 0 || i >= RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 500 * (i + 1)));
    }
  }
}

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

/** Permanently deletes a ROM from the bucket. */
export async function deleteRemoteRom(name: string): Promise<void> {
  await api<{ deleted: string }>(`/api/roms?name=${encodeURIComponent(name)}`, { method: "DELETE" });
}

/** Uploads a ROM file to the bucket. Returns the name it was stored under. */
export async function uploadRom(file: File, onProgress?: Progress): Promise<string> {
  const { name, uploadUrl } = await api<{ name: string; uploadUrl: string }>("/api/roms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size }),
  });
  // XMLHttpRequest, not fetch: fetch has no upload progress.
  await withRetry(() => put(uploadUrl, file, onProgress));
  onProgress?.(1);
  return name;
}

function put(url: string, file: File, onProgress?: Progress): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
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
}

/** Downloads a ROM from the bucket. */
export async function downloadRom(name: string, onProgress?: Progress): Promise<Uint8Array> {
  const { url } = await api<{ url: string }>(`/api/roms/url?name=${encodeURIComponent(name)}`);
  const bytes = await withRetry(() => fetchBytes(url, onProgress));
  onProgress?.(1);
  return bytes;
}

async function fetchBytes(url: string, onProgress?: Progress): Promise<Uint8Array> {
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
    let chunk: ReadableStreamReadResult<Uint8Array>;
    try {
      chunk = await reader.read();
    } catch {
      throw new RemoteError("Download was interrupted", 0);
    }
    const { done, value } = chunk;
    if (done) break;
    chunks.push(value);
    received += value.byteLength;
    if (total) onProgress?.(received / total);
  }
  if (total && received !== total) throw new RemoteError("Download was cut off", 0);
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// --- Saves -----------------------------------------------------------------------

export interface RemoteSaveLink {
  etag: string | null;
  lastModified: number;
  url: string;
}

/** The bucket's save for a ROM, or null if there isn't one. */
export async function fetchRemoteSave(name: string): Promise<RemoteSaveLink | null> {
  return (await api<{ save: RemoteSaveLink | null }>(`/api/saves?name=${encodeURIComponent(name)}`)).save;
}

export async function downloadSave(link: RemoteSaveLink): Promise<Uint8Array> {
  return withRetry(() => fetchBytes(link.url));
}

/** Uploads a save. Returns its new ETag when the storage exposes it (CORS), else null. */
export async function uploadSave(name: string, bytes: Uint8Array): Promise<string | null> {
  const { uploadUrl } = await api<{ uploadUrl: string }>("/api/saves", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, size: bytes.byteLength }),
  });
  return withRetry(async () => {
    let response: Response;
    try {
      response = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
      });
    } catch {
      throw new RemoteError("Save upload failed: storage unreachable", 0);
    }
    if (!response.ok) throw new RemoteError(`Save upload failed (storage said ${response.status})`, response.status);
    return response.headers.get("ETag");
  });
}
