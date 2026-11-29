import * as stylex from '@stylexjs/stylex'
import { Suspense, use, useCallback, useState } from 'react'
import type { Core } from './core/mgba'
import type { RomInfo } from './core/types'
import { KEY_LEGEND } from './input/keyboard'
import { colors, fonts, space } from './styles/tokens.stylex'
import { Player } from './ui/Player'
import { RomPicker } from './ui/RomPicker'

interface Props {
  corePromise: Promise<Core>
}

export default function App({ corePromise }: Props) {
  return (
    <main {...stylex.props(styles.page)}>
      <Suspense fallback={<p {...stylex.props(styles.muted)}>Loading emulator core…</p>}>
        <Emulator corePromise={corePromise} />
      </Suspense>
    </main>
  )
}

// Phase 1: main-thread emulator with a plain canvas and keyboard input.
function Emulator({ corePromise }: Props) {
  const core = use(corePromise)
  const [rom, setRom] = useState<RomInfo | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadFile = useCallback(
    async (file: File) => {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const info = core.loadRom(bytes)
      if (info) {
        setRom(info)
        setError(null)
      } else {
        setError(`“${file.name}” isn't a Game Boy, Game Boy Color or Game Boy Advance ROM.`)
      }
    },
    [core],
  )

  const isolated = globalThis.crossOriginIsolated === true

  return (
    <>
      <header {...stylex.props(styles.header)}>
        <h1 {...stylex.props(styles.title)}>gamekid</h1>
        <span {...stylex.props(styles.muted)} data-testid="core-version">
          mGBA {core.version}
        </span>
        <span {...stylex.props(isolated ? styles.ok : styles.error)} data-testid="isolation">
          {isolated ? 'cross-origin isolated' : 'NOT cross-origin isolated'}
        </span>
      </header>

      {rom ? <Player core={core} rom={rom} /> : null}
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
    </>
  )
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
