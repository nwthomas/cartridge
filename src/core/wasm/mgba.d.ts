// TypeScript bindings for emscripten-generated code.  Automatically generated at compile time.
declare var RuntimeExports: {
    /** @type {!Uint8Array} */
    HEAPU8: Uint8Array;
    /** @type {!Uint32Array} */
    HEAPU32: Uint32Array;
    /** @type {!Float32Array} */
    HEAPF32: Float32Array;
    /**
     * Given a pointer 'ptr' to a null-terminated UTF8-encoded string in the
     * emscripten HEAP, returns a copy of that string as a Javascript String object.
     *
     * @param {number} ptr
     * @param {number=} maxBytesToRead - An optional length that specifies the
     *   maximum number of bytes to read. You can omit this parameter to scan the
     *   string until the first 0 byte. If maxBytesToRead is passed, and the string
     *   at [ptr, ptr+maxBytesToReadr[ contains a null byte in the middle, then the
     *   string will cut short at that byte index.
     * @param {boolean=} ignoreNul - If true, the function will not stop on a NUL character.
     * @return {string}
     */
    UTF8ToString: (ptr: number, maxBytesToRead?: number | undefined, ignoreNul?: boolean | undefined) => string;
};
interface WasmModule {
  _gk_version(): number;
  _gk_git_commit(): number;
  _gk_unload(): void;
  _gk_load_rom(_0: number, _1: number, _2: number, _3: number): number;
  _gk_run_frame(): void;
  _gk_set_keys(_0: number): void;
  _gk_reset(): void;
  _gk_width(): number;
  _gk_height(): number;
  _gk_frame_buffer(): number;
  _gk_stride(): number;
  _gk_is_cgb(): number;
  _gk_title(): number;
  _gk_frame_counter(): number;
  _gk_audio_init(_0: number): void;
  _gk_audio_pull(): number;
  _gk_audio_samples(): number;
  _gk_save_clone(): number;
  _free(_0: number): void;
  _gk_save_data(): number;
  _malloc(_0: number): number;
}

export type MainModule = WasmModule & typeof RuntimeExports;
export default function MainModuleFactory (options?: unknown): Promise<MainModule>;
