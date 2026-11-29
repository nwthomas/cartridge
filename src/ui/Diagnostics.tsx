import * as stylex from '@stylexjs/stylex'
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Emulator } from '../core/emulator'
import { getErrors, subscribeErrors } from '../diagnostics/errors'
import { colors, fonts, radii, space } from '../styles/tokens.stylex'

const TEST_ROMS = ['input-test.gb', 'input-test.gbc', 'input-test.gba']

interface Props {
  emulator: Emulator
  romLoaded: boolean
  /** Dev only: loads one of the built-in test ROMs served from roms/test/. */
  onLoadTestRom?: (name: string) => void
}

type Bench = { state: 'idle' } | { state: 'running' } | { state: 'done'; msPerFrame: number; speed: number }

/**
 * Collapsible panel for testing on a phone, where there's no console: platform
 * capabilities, audio state, captured errors and an emulation-speed benchmark.
 */
export function Diagnostics({ emulator, romLoaded, onLoadTestRom }: Props) {
  const [open, setOpen] = useState(false)
  const [, setTick] = useState(0)
  const [bench, setBench] = useState<Bench>({ state: 'idle' })
  const errors = useSyncExternalStore(subscribeErrors, getErrors)

  // Refresh live values (audio state, viewport) while open.
  useEffect(() => {
    if (!open) return
    const id = setInterval(() => setTick((t) => t + 1), 1000)
    return () => clearInterval(id)
  }, [open])

  const runBenchmark = async () => {
    setBench({ state: 'running' })
    const result = await emulator.benchmark(600)
    setBench(result ? { state: 'done', ...result } : { state: 'idle' })
  }

  const audio = emulator.audioInfo
  const standalone =
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true

  const checks: Array<[label: string, value: string, ok?: boolean]> = [
    ['Secure context', String(isSecureContext), isSecureContext],
    ['Cross-origin isolated', String(crossOriginIsolated), crossOriginIsolated],
    [
      'SharedArrayBuffer',
      typeof SharedArrayBuffer !== 'undefined' ? 'yes' : 'no',
      typeof SharedArrayBuffer !== 'undefined',
    ],
    ['AudioWorklet', 'AudioWorkletNode' in window ? 'yes' : 'no', 'AudioWorkletNode' in window],
    ['Audio session API', 'audioSession' in navigator ? 'yes' : 'no'],
    [
      'Audio',
      audio
        ? `${audio.state}, ${audio.sampleRate} Hz, base ${(audio.baseLatency * 1000).toFixed(1)} ms`
        : 'not started',
    ],
    ['Installed (standalone)', String(standalone)],
    ['CPU threads', String(navigator.hardwareConcurrency ?? '?')],
    ['Viewport', `${innerWidth}×${innerHeight} @${devicePixelRatio}x`],
    ['User agent', navigator.userAgent],
  ]

  return (
    <details {...stylex.props(styles.panel)} data-testid="diagnostics" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary {...stylex.props(styles.summary)}>
        Diagnostics{errors.length > 0 && <span {...stylex.props(styles.error)}> · {errors.length} errors</span>}
      </summary>

      <dl {...stylex.props(styles.list)}>
        {checks.map(([label, value, ok]) => (
          <div key={label} {...stylex.props(styles.row)}>
            <dt {...stylex.props(styles.label)}>{label}</dt>
            <dd {...stylex.props(styles.value, ok === true && styles.ok, ok === false && styles.error)}>{value}</dd>
          </div>
        ))}
      </dl>

      <div {...stylex.props(styles.actions)}>
        <button
          type="button"
          {...stylex.props(styles.button)}
          disabled={!romLoaded || bench.state === 'running'}
          onClick={() => void runBenchmark()}
          data-testid="benchmark"
        >
          {bench.state === 'running' ? 'Benchmarking…' : 'Benchmark loaded ROM (600 frames)'}
        </button>
        {bench.state === 'done' && (
          <span {...stylex.props(bench.speed >= 1.5 ? styles.ok : styles.error)} data-testid="benchmark-result">
            {bench.msPerFrame.toFixed(2)} ms/frame · {bench.speed.toFixed(1)}× real time
          </span>
        )}
      </div>
      <p {...stylex.props(styles.note)}>
        Runs the game uncapped for 10 s of game time (it advances the game). A frame must finish in 16.7 ms; aim for
        1.5× or better so there's headroom for rendering.
      </p>

      {onLoadTestRom && (
        <div {...stylex.props(styles.actions)}>
          {TEST_ROMS.map((name) => (
            <button key={name} type="button" {...stylex.props(styles.button)} onClick={() => onLoadTestRom(name)}>
              {name}
            </button>
          ))}
        </div>
      )}

      {errors.length > 0 && (
        <ol {...stylex.props(styles.errors)} data-testid="errors">
          {errors.map((e, i) => (
            <li key={i}>
              <span {...stylex.props(styles.label)}>{new Date(e.time).toLocaleTimeString()}</span> {e.message}
            </li>
          ))}
        </ol>
      )}
    </details>
  )
}

const styles = stylex.create({
  panel: {
    width: 'min(560px, 100%)',
    padding: space.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    fontSize: '13px',
  },
  summary: {
    cursor: 'pointer',
    fontWeight: 600,
  },
  list: {
    display: 'grid',
    gap: space.xs,
    marginBlock: space.md,
    marginInline: 0,
  },
  row: {
    display: 'grid',
    gridTemplateColumns: '11em 1fr',
    gap: space.sm,
  },
  label: {
    color: colors.textMuted,
  },
  value: {
    margin: 0,
    fontFamily: fonts.mono,
    overflowWrap: 'anywhere',
  },
  ok: { color: colors.ok },
  error: { color: colors.error },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
    fontFamily: fonts.mono,
  },
  button: {
    paddingBlock: space.xs,
    paddingInline: space.sm,
    borderWidth: 0,
    borderRadius: radii.sm,
    backgroundColor: colors.bg,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: '13px',
    cursor: 'pointer',
  },
  note: {
    marginBlock: space.xs,
    color: colors.textMuted,
    fontSize: '12px',
  },
  errors: {
    marginTop: space.md,
    paddingLeft: space.lg,
    fontFamily: fonts.mono,
    fontSize: '12px',
    color: colors.error,
    overflowWrap: 'anywhere',
  },
})
