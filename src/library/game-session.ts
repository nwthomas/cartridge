import type { Emulator } from "../core/emulator";
import type { RomInfo } from "../core/types";
import { SaveSync, type SaveStatus } from "./save-sync";

export interface Game {
  name: string;
  title: string;
  info: RomInfo;
}

export class GameSession {
  game: Game | null = null;
  running = false;
  private saveSync: SaveSync | null = null;
  private held = 0;
  private suppressed = 0;
  private readonly emulator: Emulator;
  private readonly onChange: () => void;

  constructor(emulator: Emulator, onChange: () => void) {
    this.emulator = emulator;
    this.onChange = onChange;
  }

  get saveStatus(): SaveStatus | null {
    return this.saveSync?.status ?? null;
  }

  setButtons(mask: number): boolean {
    this.held = mask;
    if (!this.running) return false;
    this.suppressed &= mask;
    this.emulator.setButtons(mask & ~this.suppressed);
    return true;
  }

  async insert(
    name: string,
    title: string,
    bytes: Uint8Array,
    save: { bytes: Uint8Array | null; needsUpload: boolean },
  ): Promise<boolean> {
    await this.eject();
    const info = await this.emulator.loadRom(bytes, save.bytes);
    if (!info) return false;
    this.saveSync = new SaveSync(this.emulator, name);
    this.saveSync.start(save.needsUpload);
    this.game = { name, title, info };
    this.onChange();
    return true;
  }

  async eject(): Promise<void> {
    if (this.running) {
      await this.emulator.powerOff();
      this.emulator.setButtons(0);
      this.running = false;
      this.onChange();
    }
    const sync = this.saveSync;
    this.saveSync = null;
    // Detach writes the save one last time and lets any upload finish in the
    // background: ejecting shouldn't wait on the network.
    if (sync) await sync.detach();
    if (this.game) {
      this.game = null;
      this.onChange();
    }
  }

  async resume(): Promise<void> {
    if (!this.game || this.running) return;
    this.suppressed = this.held;
    this.emulator.setButtons(0);
    this.saveSync?.resume();
    await this.emulator.powerOn();
    this.running = true;
    this.onChange();
  }

  async pause(): Promise<void> {
    if (this.running) {
      await this.emulator.powerOff();
      this.emulator.setButtons(0);
      this.running = false;
      this.onChange();
    }
    await this.saveSync?.pause();
  }

  flushSave(): Promise<void> {
    return this.saveSync?.flush() ?? Promise.resolve();
  }
}
