import type { Emulator } from "../core/emulator";
import { markSaveSynced, readLocalSave, StorageFullError, storeSyncedSave, writeLocalSave } from "./local";
import { downloadSave, fetchRemoteSave, RemoteError, uploadSave } from "./remote";
import { chooseSave, type RemoteSave } from "./saves";

const POLL_MS = 1500;
const UPLOAD_DELAY_MS = 4000;
const RETRY_MS = 30_000;

export async function loadSaveFor(name: string): Promise<{ bytes: Uint8Array | null; needsUpload: boolean }> {
  const local = await readLocalSave(name).catch(() => null);
  if (local?.dirty) {
    // Unsynced progress on this device wins over anything the server holds
    // (chooseSave), so don't wait on the network to find that out.
    return { bytes: new Uint8Array(local.bytes), needsUpload: true };
  }
  let remote: RemoteSave | null = null;
  try {
    remote = await fetchRemoteSave(name);
  } catch {}
  if (chooseSave(local, remote) === "remote" && remote) {
    try {
      const bytes = await downloadSave(remote);
      try {
        await storeSyncedSave(name, bytes, remote.etag);
      } catch (error) {
        // The save is still worth inserting even if the device is out of space.
        console.error("cartridge: downloaded the save but couldn't keep it", error);
      }
      return { bytes, needsUpload: false };
    } catch (error) {
      console.error("cartridge: couldn't download the save, using this device's", error);
    }
  }
  return { bytes: local ? new Uint8Array(local.bytes) : null, needsUpload: local?.dirty ?? false };
}

export type SaveStatus =
  | { kind: "uploading" }
  | { kind: "storage-full" }
  | { kind: "pending" }
  | { kind: "failed"; offline: boolean }
  | { kind: "synced"; at: number | null };

export class SaveSync {
  private lastSyncedAt: number | null = null;
  private lastFailure: { offline: boolean } | null = null;
  private poller: ReturnType<typeof setInterval> | null = null;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  private uploading: Promise<void> | null = null;
  private storageFull = false;
  private again = false;

  private readonly emulator: Emulator;
  private readonly name: string;

  constructor(emulator: Emulator, name: string) {
    this.emulator = emulator;
    this.name = name;
  }

  get status(): SaveStatus {
    if (this.uploading) return { kind: "uploading" };
    if (this.storageFull) return { kind: "storage-full" };
    if (this.lastFailure) return { kind: "failed", offline: this.lastFailure.offline };
    if (this.uploadTimer) return { kind: "pending" };
    return { kind: "synced", at: this.lastSyncedAt };
  }

  start(needsUpload: boolean): void {
    this.resume();
    window.addEventListener("online", this.onOnline);
    if (needsUpload) this.scheduleUpload(1000);
  }

  /** Stop polling and listeners; write the save one last time and let any
   *  pending upload finish in the background — eject shouldn't wait on the network. */
  async detach(): Promise<void> {
    if (this.poller) clearInterval(this.poller);
    this.poller = null;
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = null;
    window.removeEventListener("online", this.onOnline);
    await this.poll(false);
    void this.upload();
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
      this.storageFull = false;
      if (schedule) this.scheduleUpload(UPLOAD_DELAY_MS);
    } catch (error) {
      if (error instanceof StorageFullError) {
        this.storageFull = true;
        console.error("cartridge: device storage is full; the save can't be kept here", error);
      } else {
        console.error("cartridge: couldn't store the save on this device", error);
      }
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
