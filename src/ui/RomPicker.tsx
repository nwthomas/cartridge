import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import { colors, fonts, radii, space } from '../styles/tokens.stylex'

const ROM_EXTENSIONS = ['.gb', '.gbc', '.gba']

interface Props {
  onFile: (file: File) => void
  compact?: boolean
}

/** File picker button plus a page-wide drop target for ROM files. */
export function RomPicker({ onFile, compact = false }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDragging(true)
    }
    const onLeave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDragging(false)
    }
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const file = e.dataTransfer?.files[0]
      if (file) onFile(file)
    }
    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('dragover', onOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [onFile])

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={ROM_EXTENSIONS.join(',')}
        data-testid="rom-input"
        {...stylex.props(styles.hidden)}
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          if (file) onFile(file)
          e.currentTarget.value = ''
        }}
      />
      {compact ? (
        <button type="button" {...stylex.props(styles.button)} onClick={() => inputRef.current?.click()}>
          Load another ROM
        </button>
      ) : (
        <button type="button" {...stylex.props(styles.dropzone)} onClick={() => inputRef.current?.click()}>
          <strong {...stylex.props(styles.dropTitle)}>Choose a ROM</strong>
          <span {...stylex.props(styles.dropHint)}>or drop a {ROM_EXTENSIONS.join(' / ')} file anywhere</span>
        </button>
      )}
      {dragging && <div {...stylex.props(styles.overlay)}>Drop to load</div>}
    </>
  )
}

const styles = stylex.create({
  hidden: {
    display: 'none',
  },
  button: {
    paddingBlock: space.sm,
    paddingInline: space.md,
    borderWidth: 0,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: '14px',
    cursor: 'pointer',
  },
  dropzone: {
    display: 'grid',
    gap: space.xs,
    justifyItems: 'center',
    paddingBlock: space.xl,
    paddingInline: space.lg,
    minWidth: 'min(420px, 100%)',
    borderWidth: '2px',
    borderStyle: 'dashed',
    borderColor: colors.textMuted,
    borderRadius: radii.md,
    backgroundColor: 'transparent',
    color: colors.text,
    fontFamily: fonts.body,
    cursor: 'pointer',
  },
  dropTitle: {
    fontSize: '18px',
  },
  dropHint: {
    color: colors.textMuted,
    fontSize: '14px',
  },
  overlay: {
    position: 'fixed',
    inset: 0,
    display: 'grid',
    placeItems: 'center',
    backgroundColor: 'rgba(17, 17, 20, 0.85)',
    color: colors.text,
    fontFamily: fonts.body,
    fontSize: '24px',
    pointerEvents: 'none',
  },
})
