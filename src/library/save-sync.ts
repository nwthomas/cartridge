// Keeps a running game's save on this device (IndexedDB) and in the bucket.
import type { Emulator } from "../core/emulator";
import { markSaveSynced, readLocalSave, storeSyncedSave, writeLocalSave } from "./local";
import { downloadSave, fetchRemoteSave } from "./remote";
import { chooseSave } from "./saves";
import { uploadSave } from "./remote";

const POLL_MS = 1500;
const UPLOAD_DELAY_MS = 4000;

/**
 * The save to start a game with: this device's copy, or the bucket's when another device
 * has saved since. Works offline (uses the local copy). Returns a fresh buffer.
 */
export async function loadSaveFor(name: string): Promise<{ bytes: Uint8Array | null; needsUpload: boolean }> {
  const local = await readLocalSave(name).catch(() => null);
  let remote: Awaited<ReturnType<typeof fetchRemoteSave>> = null;
  try {
    remote = await fetchRemoteSave(name);
  } catch {
    // Offline or storage down: carry on with what this device has.
  }
  if (chooseSave(local, remote) === "remote" && remote) {
    try {
      const bytes = await downloadSave(remote);
      await storeSyncedSave(name, bytes, remote.etag);
      return { bytes: bytes.slice(), needsUpload: false };
    } catch (error) {
      console.error("gamekid: couldn't download the save, using this device's", error);
    }
  }
  return { bytes: local ? new Uint8Array(local.bytes.slice(0)) : null, needsUpload: local?.dirty ?? false };
}

export class SaveSync {
  private poller: ReturnType<typeof setInterval> | null = null;
  private uploadTimer: ReturnType<typeof setTimeout> | null = null;
  private uploading: Promise<void> | null = null;
  private again = false;

  constructor(
    private readonly emulator: Emulator,
    readonly name: string,
  ) {}

  start(needsUpload: boolean): void {
    this.poller = setInterval(() => void this.poll(), POLL_MS);
    if (needsUpload) this.scheduleUpload(1000);
  }

  /** Saves now: pulls any new save from the game, stores it, and uploads it. */
  async flush(): Promise<void> {
    await this.poll(false);
    if (this.uploadTimer) clearTimeout(this.uploadTimer);
    this.uploadTimer = null;
    await this.upload();
  }

  async stop(): Promise<void> {
    if (this.poller) clearInterval(this.poller);
    this.poller = null;
    await this.flush();
  }

  private async poll(schedule = true): Promise<void> {
    try {
      const bytes = await this.emulator.takeSave();
      if (!bytes) return;
      await writeLocalSave(this.name, bytes);
      if (schedule) this.scheduleUpload(UPLOAD_DELAY_MS);
    } catch (error) {
      console.error("gamekid: couldn't store the save on this device", error);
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
        if (!save?.dirty) return;
        const etag = await uploadSave(this.name, new Uint8Array(save.bytes));
        await markSaveSynced(this.name, save.updatedAt, etag);
      } catch (error) {
        // Offline or storage down: the save stays marked dirty and goes up next time.
        console.error("gamekid: save upload failed, will retry", error);
      } finally {
        this.uploading = null;
        if (this.again) {
          this.again = false;
          this.scheduleUpload(1000);
        }
      }
    })();
    return this.uploading;
  }
}
