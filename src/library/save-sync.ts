import type { Emulator } from "../core/emulator";
import { markSaveSynced, readLocalSave, storeSyncedSave, writeLocalSave } from "./local";
import { downloadSave, fetchRemoteSave, RemoteError, uploadSave } from "./remote";
import { chooseSave, type RemoteSave } from "./saves";

const POLL_MS = 1500;
const UPLOAD_DELAY_MS = 4000;
const RETRY_MS = 30_000;

export async function loadSaveFor(name: string): Promise<{ bytes: Uint8Array | null; needsUpload: boolean }> {
  const local = await readLocalSave(name).catch(() => null);
  let remote: RemoteSave | null = null;
  try {
    remote = await fetchRemoteSave(name);
  } catch {}
  if (chooseSave(local, remote) === "remote" && remote) {
    try {
      const bytes = await downloadSave(remote);
      await storeSyncedSave(name, bytes, remote.etag);
      return { bytes: bytes.slice(), needsUpload: false };
    } catch (error) {
      console.error("cartridge: couldn't download the save, using this device's", error);
    }
  }
  return { bytes: local ? new Uint8Array(local.bytes.slice(0)) : null, needsUpload: local?.dirty ?? false };
}

export type SaveStatus =
  | { kind: "uploading" }
  | { kind: "pending" }
  | { kind: "failed"; offline: boolean }
  | { kind: "synced"; at: number | null };

export class SaveSync {
  private lastSyncedAt: number | null = null;
  private lastFailure: { offline: boolean } | null = null;
  private poller: ReturnType<typeof setInterval> | null = null;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  private uploading: Promise<void> | null = null;
  private again = false;

  private readonly emulator: Emulator;
  private readonly name: string;

  constructor(emulator: Emulator, name: string) {
    this.emulator = emulator;
    this.name = name;
  }

  get status(): SaveStatus {
    if (this.uploading) return { kind: "uploading" };
    if (this.lastFailure) return { kind: "failed", offline: this.lastFailure.offline };
    if (this.uploadTimer) return { kind: "pending" };
    return { kind: "synced", at: this.lastSyncedAt };
  }

  start(needsUpload: boolean): void {
    this.resume();
    window.addEventListener("online", this.onOnline);
    if (needsUpload) this.scheduleUpload(1000);
  }

  stop(): void {
    if (this.poller) clearInterval(this.poller);
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.poller = null;
    this.uploadTimer = null;
    window.removeEventListener("online", this.onOnline);
  }

  resume(): void {
    this.poller ??= setInterval(() => void this.poll(), POLL_MS);
  }

  async pause(): Promise<void> {
    if (this.poller) clearInterval(this.poller);
    this.poller = null;
    await this.flush();
  }

  async flush(): Promise<void> {
    await this.poll(false);
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = null;
    await this.upload();
  }

  private readonly onOnline = () => {
    if (this.lastFailure) this.scheduleUpload(1000);
  };

  private async poll(schedule = true): Promise<void> {
    try {
      const bytes = await this.emulator.takeSave();
      if (!bytes) return;
      await writeLocalSave(this.name, bytes);
      if (schedule) this.scheduleUpload(UPLOAD_DELAY_MS);
    } catch (error) {
      console.error("cartridge: couldn't store the save on this device", error);
    }
  }

  private scheduleUpload(delay: number): void {
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = setTimeout(() => {
      this.uploadTimer = null;
      void this.upload();
    }, delay);
  }

  private upload(): Promise<void> {
    if (this.uploading) {
      this.again = true;
      return this.uploading;
    }
    this.uploading = (async () => {
      try {
        const save = await readLocalSave(this.name);
        if (!save?.dirty) {
          this.lastFailure = null;
          return;
        }
        const etag = await uploadSave(this.name, new Uint8Array(save.bytes));
        await markSaveSynced(this.name, save.updatedAt, etag);
        this.lastSyncedAt = Date.now();
        this.lastFailure = null;
      } catch (error) {
        // The save stays dirty and goes up next time.
        const offline = error instanceof RemoteError && error.status === 0;
        this.lastFailure = { offline };
        (offline ? console.warn : console.error)("cartridge: save upload failed, will retry", error);
      } finally {
        this.uploading = null;
        if (this.again) {
          this.again = false;
          this.scheduleUpload(1000);
        } else if (this.lastFailure && !this.uploadTimer) {
          this.scheduleUpload(RETRY_MS);
        }
      }
    })();
    return this.uploading;
  }
}
