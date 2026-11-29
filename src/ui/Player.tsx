import * as stylex from '@stylexjs/stylex'
import { useEffect, useRef, useState } from 'react'
import type { Emulator } from '../core/emulator'
import { Button, type ButtonName, type RomInfo } from '../core/types'
import { attachKeyboard } from '../input/keyboard'
import { colors, fonts, radii, space } from '../styles/tokens.stylex'

interface Props {
  emulator: Emulator
  rom: RomInfo
}

interface Stats {
  fps: number
  /** Audio buffered ahead of the speakers, or null when running silently. */
  audioMs: number | null
  underruns: number
}

/**
 * Shows the emulator's newest frame on a 2D canvas and owns the power switch.
 * Emulation runs in the worker; this only draws and forwards input.
 */
export function Player({ emulator, rom }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [held, setHeld] = useState(0)
  const [on, setOn] = useState(false)
  const [stats, setStats] = useState<Stats>({ fps: 0, audioMs: null, underruns: 0 })
  const scale = useIntegerScale(rom.width, rom.height)

  useEffect(
    () =>
      attachKeyboard((mask) => {
        // A key press is a user gesture, so it can power on (and start audio) too.
        if (mask !== 0 && !emulator.isOn) {
          void emulator.powerOn()
          setOn(true)
        }
        emulator.setButtons(mask)
        setHeld(mask)
      }),
    [emulator],
  )

  useEffect(() => {
    const onVisibility = () => void emulator.setPageVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [emulator])

  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d', { alpha: false })!
    let image = new ImageData(rom.width, rom.height)
    let out = new Uint32Array(image.data.buffer)
    let seq = 0
    let raf = 0
    let windowStart = performance.now()
    let windowSeq = 0

    const tick = (now: number) => {
      const frame = emulator.frames.latest(seq)
      if (frame) {
        if (frame.width !== image.width || frame.height !== image.height) {
          canvas.width = frame.width
          canvas.height = frame.height
          image = new ImageData(frame.width, frame.height)
          out = new Uint32Array(image.data.buffer)
        }
        out.set(frame.pixels) // ImageData can't wrap shared memory, so copy
        ctx.putImageData(image, 0, 0)
        seq = frame.seq
      }

      if (now - windowStart >= 1000) {
        const rate = emulator.sampleRate
        setStats({
          fps: ((seq - windowSeq) * 1000) / (now - windowStart),
          audioMs: rate ? (emulator.audio.available() / rate) * 1000 : null,
          underruns: emulator.audio.underruns,
        })
        windowStart = now
        windowSeq = seq
      }
      raf = requestAnimationFrame(tick)
    }

    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [emulator, rom])

  const togglePower = () => {
    setOn(!on)
    void (on ? emulator.powerOff() : emulator.powerOn())
  }

  return (
    <div {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.screen)}>
        <canvas
          ref={canvasRef}
          width={rom.width}
          height={rom.height}
          data-testid="screen"
          {...stylex.props(styles.canvas, !on && styles.canvasOff, styles.size(rom.width * scale, rom.height * scale))}
        />
        {!on && (
          <button type="button" data-testid="press-on" {...stylex.props(styles.pressOn)} onClick={togglePower}>
            <span {...stylex.props(styles.pressOnLabel)}>Press ON</span>
            <span {...stylex.props(styles.pressOnHint)}>tap here, or press any game key</span>
          </button>
        )}
      </div>
      <div {...stylex.props(styles.meta)}>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          data-testid="power"
          {...stylex.props(styles.power, on && styles.powerOn)}
          onClick={togglePower}
        >
          <span {...stylex.props(styles.led, on && styles.ledOn)} />
          {on ? 'ON' : 'OFF'}
        </button>
        <span {...stylex.props(styles.badge)} data-testid="system">
          {rom.system.toUpperCase()}
        </span>
        <span data-testid="title">{rom.title || 'Untitled'}</span>
        <span {...stylex.props(styles.muted)} data-testid="fps">
          {stats.fps.toFixed(1)} fps
        </span>
        <span {...stylex.props(styles.muted)} data-testid="audio">
          {stats.audioMs === null ? 'no sound' : `sound ${stats.audioMs.toFixed(0)} ms · ${stats.underruns} underruns`}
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
    transition: 'filter 200ms',
  },
  canvasOff: {
    filter: 'brightness(0.35) saturate(0.4)',
  },
  screen: {
    position: 'relative',
  },
  pressOn: {
    position: 'absolute',
    inset: 0,
    display: 'grid',
    placeContent: 'center',
    justifyItems: 'center',
    gap: space.xs,
    borderWidth: 0,
    borderRadius: radii.sm,
    backgroundColor: 'transparent',
    color: colors.text,
    fontFamily: fonts.body,
    cursor: 'pointer',
  },
  pressOnLabel: {
    fontSize: '22px',
    fontWeight: 700,
    letterSpacing: '0.04em',
  },
  pressOnHint: {
    fontSize: '13px',
    color: colors.textMuted,
  },
  size: (width: number, height: number) => ({
    width: `${width}px`,
    height: `${height}px`,
  }),
  meta: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    fontFamily: fonts.mono,
    fontSize: '14px',
  },
  power: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: space.sm,
    paddingBlock: space.xs,
    paddingInline: space.md,
    borderWidth: 0,
    borderRadius: '999px',
    backgroundColor: colors.surface,
    color: colors.textMuted,
    fontFamily: fonts.mono,
    fontSize: '13px',
    fontWeight: 700,
    cursor: 'pointer',
  },
  powerOn: {
    color: colors.text,
  },
  led: {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: '#3a1a1a',
  },
  ledOn: {
    backgroundColor: '#ff4d4d',
    boxShadow: '0 0 8px #ff4d4d',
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
