// Thin C API over mGBA's mCore, exported to JavaScript.
//
// One core instance at a time. All functions are called from the emulator
// worker; nothing here touches the DOM, threads, or the filesystem.
// Every exported symbol is prefixed `gk_` (scripts/build-core.sh exports
// anything marked EMSCRIPTEN_KEEPALIVE with that prefix).

#include <emscripten/emscripten.h>
#include <stdbool.h>
#include <stdlib.h>
#include <string.h>

#include <mgba-util/audio-buffer.h>
#include <mgba-util/audio-resampler.h>
#include <mgba-util/vfs.h>
#include <mgba/core/config.h>
#include <mgba/core/core.h>
#include <mgba/core/version.h>
#include <mgba/internal/gb/gb.h>

// Big enough for the largest screen (GBA 240x160, or GB with SGB borders 256x224).
#define GK_MAX_WIDTH 256
#define GK_MAX_HEIGHT 224

// Matches the JS `Platform` values in src/core/types.ts.
enum {
  GK_PLATFORM_NONE = -1,
  GK_PLATFORM_GB = 0, // DMG or GBC; gk_is_cgb() tells them apart
  GK_PLATFORM_GBA = 1,
};

// Audio: the core's native-rate output (131072 Hz for GB, usually 32768 Hz for GBA) is
// resampled to the AudioContext rate, then handed to JS as interleaved stereo floats.
#define GK_AUDIO_CHANNELS 2
#define GK_AUDIO_FRAMES 8192      // resampled frames held between pulls
#define GK_CORE_AUDIO_FRAMES 8192 // core-side buffer; GB makes ~2200 frames per video frame

static struct mCore* core = NULL;
static mColor* video = NULL;

static struct mAudioBuffer audioOut;
static struct mAudioResampler resampler;
static bool audioReady = false;
static int16_t pcm[GK_AUDIO_FRAMES * GK_AUDIO_CHANNELS];
static float pcmFloat[GK_AUDIO_FRAMES * GK_AUDIO_CHANNELS];

EMSCRIPTEN_KEEPALIVE const char* gk_version(void) {
  return projectVersion;
}

EMSCRIPTEN_KEEPALIVE const char* gk_git_commit(void) {
  return gitCommitShort;
}

EMSCRIPTEN_KEEPALIVE void gk_unload(void) {
  if (core) {
    core->unloadROM(core);
    mCoreConfigDeinit(&core->config);
    core->deinit(core);
    core = NULL;
  }
}

// Loads a ROM from a buffer the caller owns (the bytes are copied, so the caller
// can free it afterwards). Returns the platform, or GK_PLATFORM_NONE on failure.
EMSCRIPTEN_KEEPALIVE int gk_load_rom(const void* data, size_t size) {
  gk_unload();

  struct VFile* rom = VFileMemChunk(data, size);
  if (!rom) {
    return GK_PLATFORM_NONE;
  }

  core = mCoreFindVF(rom);
  if (!core) {
    rom->close(rom);
    return GK_PLATFORM_NONE;
  }

  if (!core->init(core)) {
    rom->close(rom);
    core = NULL;
    return GK_PLATFORM_NONE;
  }
  mCoreInitConfig(core, NULL);

  // No Nintendo BIOS: GBA uses mGBA's built-in HLE BIOS, GB/GBC skip the boot ROM.
  struct mCoreOptions opts = {
    .useBios = false,
    .skipBios = true,
    .volume = 0x100,
  };
  mCoreConfigLoadDefaults(&core->config, &opts);
  mCoreLoadConfig(core);

  if (!video) {
    video = calloc(GK_MAX_WIDTH * GK_MAX_HEIGHT, sizeof(mColor));
  }
  core->setVideoBuffer(core, video, GK_MAX_WIDTH);

  if (!core->loadROM(core, rom)) {
    rom->close(rom);
    mCoreConfigDeinit(&core->config);
    core->deinit(core);
    core = NULL;
    return GK_PLATFORM_NONE;
  }

  // A growable in-memory save file. Phase 4 swaps in persisted bytes.
  core->loadSave(core, VFileMemChunk(NULL, 0));

  core->setAudioBufferSize(core, GK_CORE_AUDIO_FRAMES);
  if (audioReady) {
    mAudioBufferClear(&audioOut);
  }

  core->reset(core);

  switch (core->platform(core)) {
  case mPLATFORM_GBA:
    return GK_PLATFORM_GBA;
  case mPLATFORM_GB:
    return GK_PLATFORM_GB;
  default:
    gk_unload();
    return GK_PLATFORM_NONE;
  }
}

EMSCRIPTEN_KEEPALIVE void gk_run_frame(void) {
  if (core) {
    core->runFrame(core);
  }
}

// Bit layout (same for GB and GBA; GB ignores R/L):
// 0 A, 1 B, 2 Select, 3 Start, 4 Right, 5 Left, 6 Up, 7 Down, 8 R, 9 L
EMSCRIPTEN_KEEPALIVE void gk_set_keys(uint32_t keys) {
  if (core) {
    core->setKeys(core, keys);
  }
}

EMSCRIPTEN_KEEPALIVE void gk_reset(void) {
  if (core) {
    core->reset(core);
  }
}

EMSCRIPTEN_KEEPALIVE unsigned gk_width(void) {
  unsigned w = 0, h = 0;
  if (core) {
    core->currentVideoSize(core, &w, &h);
  }
  return w;
}

EMSCRIPTEN_KEEPALIVE unsigned gk_height(void) {
  unsigned w = 0, h = 0;
  if (core) {
    core->currentVideoSize(core, &w, &h);
  }
  return h;
}

// Each pixel is 32 bits, laid out R, G, B, X in memory. Row stride = gk_stride() pixels.
EMSCRIPTEN_KEEPALIVE mColor* gk_frame_buffer(void) {
  return video;
}

EMSCRIPTEN_KEEPALIVE unsigned gk_stride(void) {
  return GK_MAX_WIDTH;
}

// 1 if a GB-platform game is running on Game Boy Color hardware (the model mGBA
// picked from the cartridge header), 0 for DMG/SGB or for GBA.
EMSCRIPTEN_KEEPALIVE int gk_is_cgb(void) {
  if (!core || core->platform(core) != mPLATFORM_GB) {
    return 0;
  }
  const struct GB* gb = core->board;
  return (gb->model & GB_MODEL_CGB) ? 1 : 0;
}

// Internal title from the ROM header (up to 16 chars). Valid until the next call.
EMSCRIPTEN_KEEPALIVE const char* gk_title(void) {
  static struct mGameInfo info;
  memset(&info, 0, sizeof(info));
  if (core) {
    core->getGameInfo(core, &info);
  }
  return info.title;
}

EMSCRIPTEN_KEEPALIVE int gk_frame_counter(void) {
  return core ? (int) core->frameCounter(core) : 0;
}

// Sets the output sample rate (the AudioContext's). Safe to call again to change it.
EMSCRIPTEN_KEEPALIVE void gk_audio_init(unsigned sampleRate) {
  if (audioReady) {
    mAudioResamplerDeinit(&resampler);
    mAudioBufferDeinit(&audioOut);
  }
  mAudioBufferInit(&audioOut, GK_AUDIO_FRAMES, GK_AUDIO_CHANNELS);
  mAudioResamplerInit(&resampler, mINTERPOLATOR_SINC);
  mAudioResamplerSetDestination(&resampler, &audioOut, sampleRate);
  audioReady = true;
}

// Resamples everything the core produced since the last pull. Returns the number of
// stereo frames now in gk_audio_samples(). Call after every gk_run_frame, even when the
// output is discarded, so the core's buffer never fills.
EMSCRIPTEN_KEEPALIVE size_t gk_audio_pull(void) {
  if (!core || !audioReady) {
    return 0;
  }
  // The GBA rate can change at runtime (games pick their own sample interval).
  mAudioResamplerSetSource(&resampler, core->getAudioBuffer(core), core->audioSampleRate(core),
                           true);
  mAudioResamplerProcess(&resampler);
  size_t frames = mAudioBufferRead(&audioOut, pcm, GK_AUDIO_FRAMES);
  for (size_t i = 0; i < frames * GK_AUDIO_CHANNELS; i++) {
    pcmFloat[i] = (float) pcm[i] / 32768.0f;
  }
  return frames;
}

// Interleaved L/R floats in [-1, 1). Valid until the next gk_audio_pull.
EMSCRIPTEN_KEEPALIVE const float* gk_audio_samples(void) {
  return pcmFloat;
}
