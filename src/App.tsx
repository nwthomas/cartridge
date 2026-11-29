import * as stylex from '@stylexjs/stylex'
import { use, Suspense } from 'react'
import type { Core } from './core/mgba'
import { colors, fonts, radii, space } from './styles/tokens.stylex'

interface Props {
  corePromise: Promise<Core>
}

// Phase 0 status screen: proves cross-origin isolation and that the WASM core loads.
export default function App({ corePromise }: Props) {
  const isolated = globalThis.crossOriginIsolated === true
  const sab = typeof SharedArrayBuffer !== 'undefined'

  return (
    <main {...stylex.props(styles.page)}>
      <h1 {...stylex.props(styles.title)}>gamekid</h1>
      <dl {...stylex.props(styles.card)}>
        <Row label="Cross-origin isolated" ok={isolated} value={String(isolated)} />
        <Row label="SharedArrayBuffer" ok={sab} value={sab ? 'available' : 'missing'} />
        <Suspense fallback={<Row label="mGBA core" value="loading…" />}>
          <CoreRow corePromise={corePromise} />
        </Suspense>
      </dl>
    </main>
  )
}

function CoreRow({ corePromise }: Props) {
  const core = use(corePromise)
  return <Row label="mGBA core" ok value={core.version} testId="core-version" />
}

function Row({ label, value, ok, testId }: { label: string; value: string; ok?: boolean; testId?: string }) {
  return (
    <div {...stylex.props(styles.row)}>
      <dt {...stylex.props(styles.label)}>{label}</dt>
      <dd {...stylex.props(styles.value, ok === true && styles.ok, ok === false && styles.error)} data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}

const styles = stylex.create({
  page: {
    minHeight: '100%',
    display: 'grid',
    placeContent: 'center',
    gap: space.lg,
    padding: space.lg,
    color: colors.text,
    backgroundColor: colors.bg,
    fontFamily: fonts.body,
  },
  title: {
    margin: 0,
    fontSize: '28px',
    fontWeight: 700,
    letterSpacing: '-0.02em',
  },
  card: {
    margin: 0,
    display: 'grid',
    gap: space.sm,
    padding: space.md,
    minWidth: 'min(420px, 100%)',
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: space.md,
  },
  label: {
    color: colors.textMuted,
  },
  value: {
    margin: 0,
    fontFamily: fonts.mono,
  },
  ok: { color: colors.ok },
  error: { color: colors.error },
})
