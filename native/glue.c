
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

#define GK_MAX_WIDTH 256
#define GK_MAX_HEIGHT 224

// Matches `Platform` in src/core/types.ts.
enum {
  GK_PLATFORM_NONE = -1,
  GK_PLATFORM_GB = 0,
  GK_PLATFORM_GBA = 1,
};

#define GK_AUDIO_CHANNELS 2
#define GK_AUDIO_FRAMES 8192
#define GK_CORE_AUDIO_FRAMES 8192

static struct mCore* core = NULL;
static mColor* video = NULL;

static struct mAudioBuffer audioOut;
static struct mAudioResampler resampler;
static bool audioReady = false;
static int16_t pcm[GK_AUDIO_FRAMES * GK_AUDIO_CHANNELS];
static float pcmFloat[GK_AUDIO_FRAMES * GK_AUDIO_CHANNELS];
static void* saveCopy = NULL;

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

EMSCRIPTEN_KEEPALIVE int gk_load_rom(const void* data, size_t size, const void* save,
                                     size_t saveSize) {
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

  // Loading the save here lets mGBA detect the save type from its size.
  core->loadSave(core, VFileMemChunk(saveSize ? save : NULL, saveSize));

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

// Bits match `Button` in src/core/types.ts.
EMSCRIPTEN_KEEPALIVE void gk_set_keys(uint32_t keys) {
  if (core) {
    core->setKeys(core, keys);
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

EMSCRIPTEN_KEEPALIVE mColor* gk_frame_buffer(void) {
  return video;
}

EMSCRIPTEN_KEEPALIVE unsigned gk_stride(void) {
  return GK_MAX_WIDTH;
}

EMSCRIPTEN_KEEPALIVE int gk_is_cgb(void) {
  if (!core || core->platform(core) != mPLATFORM_GB) {
    return 0;
  }
  const struct GB* gb = core->board;
  return (gb->model & GB_MODEL_CGB) ? 1 : 0;
}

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

EMSCRIPTEN_KEEPALIVE size_t gk_audio_pull(void) {
  if (!core || !audioReady) {
    return 0;
  }
  mAudioResamplerSetSource(&resampler, core->getAudioBuffer(core), core->audioSampleRate(core),
                           true);
  mAudioResamplerProcess(&resampler);
  size_t frames = mAudioBufferRead(&audioOut, pcm, GK_AUDIO_FRAMES);
  for (size_t i = 0; i < frames * GK_AUDIO_CHANNELS; i++) {
    pcmFloat[i] = (float) pcm[i] / 32768.0f;
  }
  return frames;
}

EMSCRIPTEN_KEEPALIVE const float* gk_audio_samples(void) {
  return pcmFloat;
}

EMSCRIPTEN_KEEPALIVE size_t gk_save_clone(void) {
  free(saveCopy);
  saveCopy = NULL;
  if (!core) {
    return 0;
  }
  return core->savedataClone(core, &saveCopy);
}

EMSCRIPTEN_KEEPALIVE const void* gk_save_data(void) {
  return saveCopy;
}
