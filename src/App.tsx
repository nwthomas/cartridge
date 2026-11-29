import * as stylex from '@stylexjs/stylex'
import { Component, Suspense, use, useCallback, useState, type ReactNode } from 'react'
import type { Emulator } from './core/emulator'
import type { RomInfo } from './core/types'
import { KEY_LEGEND } from './input/keyboard'
import { colors, fonts, space } from './styles/tokens.stylex'
import { Diagnostics } from './ui/Diagnostics'
import { Player } from './ui/Player'
import { RomPicker } from './ui/RomPicker'

interface Props {
  emulatorPromise: Promise<Emulator>
}

export default function App({ emulatorPromise }: Props) {
  return (
    <main {...stylex.props(styles.page)}>
      <StartupErrorBoundary>
        <Suspense fallback={<p {...stylex.props(styles.muted)}>Loading emulator core…</p>}>
          <Console emulatorPromise={emulatorPromise} />
        </Suspense>
      </StartupErrorBoundary>
    </main>
  )
}

// Phase 2: the emulator runs in a worker; this picks ROMs and shows the player.
function Console({ emulatorPromise }: Props) {
  const emulator = use(emulatorPromise)
  const [rom, setRom] = useState<RomInfo | null>(null)
  const [loads, setLoads] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const loadFile = useCallback(
    async (file: File) => {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const info = await emulator.loadRom(bytes)
      if (info) {
        setRom(info)
        setLoads((n) => n + 1)
        setError(null)
      } else {
        setError(`“${file.name}” isn't a Game Boy, Game Boy Color or Game Boy Advance ROM.`)
      }
    },
    [emulator],
  )

  const loadTestRom = useCallback(
    async (name: string) => {
      const response = await fetch(`/roms/test/${name}`)
      if (!response.ok) {
        setError(`Couldn't fetch roms/test/${name} (${response.status}). Run \`make test-roms\`.`)
        return
      }
      await loadFile(new File([await response.arrayBuffer()], name))
    },
    [loadFile],
  )

  const isolated = globalThis.crossOriginIsolated === true

  return (
    <>
      <header {...stylex.props(styles.header)}>
        <h1 {...stylex.props(styles.title)}>gamekid</h1>
        <span {...stylex.props(styles.muted)} data-testid="core-version">
          mGBA {emulator.version}
        </span>
        <span {...stylex.props(isolated ? styles.ok : styles.error)} data-testid="isolation">
          {isolated ? 'cross-origin isolated' : 'NOT cross-origin isolated'}
        </span>
      </header>

      {/* Keyed per load so the power switch starts OFF for every ROM */}
      {rom ? <Player key={loads} emulator={emulator} rom={rom} /> : null}
      <RomPicker onFile={loadFile} compact={rom !== null} />
      {error && (
        <p {...stylex.props(styles.error)} role="alert">
          {error}
        </p>
      )}

      <dl {...stylex.props(styles.legend)}>
        {KEY_LEGEND.map(([keys, button]) => (
          <div key={button} {...stylex.props(styles.legendRow)}>
            <dt {...stylex.props(styles.muted)}>{keys}</dt>
            <dd {...stylex.props(styles.legendValue)}>{button}</dd>
          </div>
        ))}
      </dl>

      <Diagnostics
        emulator={emulator}
        romLoaded={rom !== null}
        onLoadTestRom={import.meta.env.DEV ? (name) => void loadTestRom(name) : undefined}
      />
    </>
  )
}

/** Shows why the emulator couldn't start (e.g. no cross-origin isolation on a phone). */
class StartupErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div role="alert" {...stylex.props(styles.startupError)}>
        <h1 {...stylex.props(styles.title)}>gamekid couldn't start</h1>
        <p {...stylex.props(styles.error)}>{error.message}</p>
        <p {...stylex.props(styles.muted)}>
          secure context: {String(isSecureContext)} · cross-origin isolated: {String(crossOriginIsolated)} ·
          SharedArrayBuffer: {typeof SharedArrayBuffer !== 'undefined' ? 'yes' : 'no'}
        </p>
      </div>
    )
  }
}

const styles = stylex.create({
  page: {
    minHeight: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.lg,
    padding: space.lg,
    color: colors.text,
    backgroundColor: colors.bg,
    fontFamily: fonts.body,
  },
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'center',
    columnGap: space.md,
    rowGap: space.xs,
    fontSize: '13px',
  },
  title: {
    margin: 0,
    fontSize: '24px',
    fontWeight: 700,
    letterSpacing: '-0.02em',
  },
  muted: { color: colors.textMuted },
  ok: { color: colors.ok },
  error: { color: colors.error },
  startupError: {
    display: 'grid',
    gap: space.sm,
    maxWidth: '560px',
    textAlign: 'center',
  },
  legend: {
    margin: 0,
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.md,
    fontSize: '12px',
  },
  legendRow: {
    display: 'flex',
    gap: space.xs,
  },
  legendValue: {
    margin: 0,
    fontWeight: 600,
  },
})
