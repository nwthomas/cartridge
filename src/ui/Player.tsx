import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import type { Core } from '../core/mgba'
import { Button, FRAMES_PER_SECOND, type ButtonName, type RomInfo } from '../core/types'
import { attachKeyboard } from '../input/keyboard'
import { colors, fonts, radii, space } from '../styles/tokens.stylex'

const FRAME_MS = 1000 / FRAMES_PER_SECOND
const MAX_CATCH_UP = 4 // frames; beyond this we drop time instead of fast-forwarding

interface Props {
  core: Core
  rom: RomInfo
}

/**
 * Phase 1 player: runs the core on the main thread, paced by wall-clock time
 * (so 120 Hz displays don't double the speed), and blits frames to a 2D canvas.
 * Phase 2 replaces this with a worker paced by the audio clock.
 */
export function Player({ core, rom }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [held, setHeld] = useState(0)
  const [fps, setFps] = useState(0)
  const scale = useIntegerScale(rom.width, rom.height)

  useEffect(() => {
    return attachKeyboard((mask) => {
      core.setButtons(mask)
      setHeld(mask)
    })
  }, [core])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    let image = new ImageData(rom.width, rom.height)
    let out = new Uint32Array(image.data.buffer)

    const draw = () => {
      const { pixels, stride, width, height } = core.frame()
      if (width !== image.width || height !== image.height) {
        canvas.width = width
        canvas.height = height
        image = new ImageData(width, height)
        out = new Uint32Array(image.data.buffer)
      }
      // mGBA leaves the 4th byte undefined; force opaque alpha.
      for (let y = 0; y < height; y++) {
        const src = y * stride
        const dst = y * width
        for (let x = 0; x < width; x++) out[dst + x] = pixels[src + x] | 0xff000000
      }
      ctx.putImageData(image, 0, 0)
    }

    let raf = 0
    let last = performance.now()
    let acc = 0
    let frames = 0
    let fpsWindowStart = last

    const tick = (now: number) => {
      acc += Math.min(now - last, 250)
      last = now
      let ran = 0
      while (acc >= FRAME_MS && ran < MAX_CATCH_UP) {
        core.runFrame()
        acc -= FRAME_MS
        ran++
      }
      if (ran === MAX_CATCH_UP) acc = 0
      if (ran > 0) draw()

      frames += ran
      if (now - fpsWindowStart >= 1000) {
        setFps((frames * 1000) / (now - fpsWindowStart))
        frames = 0
        fpsWindowStart = now
      }
      raf = requestAnimationFrame(tick)
    }

    draw()
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [core, rom])

  return (
    <div {...stylex.props(styles.root)}>
      <canvas
        ref={canvasRef}
        width={rom.width}
        height={rom.height}
        data-testid="screen"
        {...stylex.props(styles.canvas, styles.size(rom.width * scale, rom.height * scale))}
      />
      <div {...stylex.props(styles.meta)}>
        <span {...stylex.props(styles.badge)} data-testid="system">
          {rom.system.toUpperCase()}
        </span>
        <span data-testid="title">{rom.title || 'Untitled'}</span>
        <span {...stylex.props(styles.muted)}>
          {rom.width}×{rom.height}
        </span>
        <span {...stylex.props(styles.muted)} data-testid="fps">
          {fps.toFixed(1)} fps
        </span>
      </div>
      <HeldButtons mask={held} gba={rom.system === 'gba'} />
    </div>
  )
}

function HeldButtons({ mask, gba }: { mask: number; gba: boolean }) {
  const names = (Object.keys(Button) as ButtonName[]).filter((n) => gba || (n !== 'L' && n !== 'R'))
  return (
    <div {...stylex.props(styles.held)} data-testid="held">
      {names.map((name) => (
        <span key={name} {...stylex.props(styles.key, (mask & Button[name]) !== 0 && styles.keyOn)}>
          {name}
        </span>
      ))}
    </div>
  )
}

/** Largest whole-number scale that fits the viewport, so pixels stay square and crisp. */
function useIntegerScale(width: number, height: number) {
  const [scale, setScale] = useState(() => fitScale(width, height))
  useEffect(() => {
    const onResize = () => setScale(fitScale(width, height))
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [width, height])
  return scale
}

function fitScale(width: number, height: number) {
  return Math.max(1, Math.floor(Math.min((window.innerWidth * 0.9) / width, (window.innerHeight * 0.6) / height)))
}

const styles = stylex.create({
  root: {
    display: 'grid',
    justifyItems: 'center',
    gap: space.md,
  },
  canvas: {
    display: 'block',
    imageRendering: 'pixelated',
    backgroundColor: '#000',
    borderRadius: radii.sm,
  },
  size: (width: number, height: number) => ({
    width: `${width}px`,
    height: `${height}px`,
  }),
  meta: {
    display: 'flex',
    alignItems: 'center',
    gap: space.md,
    fontFamily: fonts.mono,
    fontSize: '14px',
  },
  badge: {
    paddingBlock: '2px',
    paddingInline: space.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    color: colors.ok,
    fontWeight: 700,
  },
  muted: {
    color: colors.textMuted,
  },
  held: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.xs,
    fontFamily: fonts.mono,
    fontSize: '12px',
  },
  key: {
    paddingBlock: '2px',
    paddingInline: space.sm,
    borderRadius: radii.sm,
    backgroundColor: colors.surface,
    color: colors.textMuted,
  },
  keyOn: {
    backgroundColor: colors.ok,
    color: colors.bg,
  },
})
