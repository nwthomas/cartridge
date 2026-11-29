// Shared between the main thread and the AudioWorklet. Kept apart from worklet.ts
// because importing that file runs it, and AudioWorkletProcessor only exists in the
// worklet's own scope.

export const PROCESSOR_NAME = 'gamekid-audio'

export interface ProcessorOptions {
  audio: SharedArrayBuffer
}
