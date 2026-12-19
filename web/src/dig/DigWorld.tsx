import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DIGGER_H, DIGGER_W, DiggerSprite } from './Digger.tsx';
import {
  DIGGER_COLORS,
  DIRT_H,
  LAYERS,
  LAYER_COUNT,
  STRIP_H,
  STRIP_W,
  SURFACE_Y,
  WORLD_H,
  DIG_MS,
  depthOf,
  dirtUrl,
  layerTop,
  stripUrl,
} from './world.ts';

export interface DigWorldProps {
  diggers: { id: string; name: string; score: number }[];
  ringOfFireAt: number | null;
  /**
   * Camera target: a player's id, 'deepest', or 'core' (the Ring of Fire).
   * With `tour`, the camera first looks at the middle of the pack, then moves on.
   */
  follow: string;
  tour?: boolean;
  /** Horizontal band (1× world px) the diggers spread across. */
  lane?: [number, number];
  /** Where on screen the camera puts its target, as a fraction of the height. */
  focus?: number;
  /**
   * Scale: whole screen pixels per world pixel. zoom 1 fits the world's width on screen;
   * above 1 the world is wider than the screen and the camera pans sideways to `me`.
   */
  zoom?: number;
  /** Sprite size relative to the world scale. */
  spriteRatio?: number;
  me?: string;
  names?: boolean;
  /** How far (fraction of screen height) the camera may rise above the surface into open sky. */
  headroom?: number;
}

function useViewport() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
}

/**
 * The cross-section everyone digs through, filling the screen behind the UI. Diggers
 * sink to their depth with a dig animation and leave a tunnel; the camera glides to
 * follow. Pixel art scales by whole numbers only.
 */
export function DigWorld({
  diggers,
  ringOfFireAt,
  follow,
  tour = false,
  lane = [12, STRIP_W - 12],
  focus = 0.6,
  zoom = 1,
  spriteRatio = 0.5,
  me,
  names = true,
  headroom = 0,
}: DigWorldProps) {
  const { w: vw, h: vh } = useViewport();
  const k = Math.max(2, (zoom > 1 ? Math.ceil : Math.floor)((vw * zoom) / STRIP_W));
  const s = Math.max(2, Math.round(k * spriteRatio));

  // Stable order (and color) for each digger, whatever the scoreboard order.
  const [laneA, laneB] = lane;
  const placed = useMemo(() => {
    const sorted = [...diggers].sort((a, b) => a.id.localeCompare(b.id));
    const n = Math.max(1, sorted.length);
    const [a, b] = [laneA, laneB];
    return sorted.map((d, i) => ({
      ...d,
      x: a + ((i + 0.5) * (b - a)) / n,
      y: depthOf(d.score, ringOfFireAt),
      color: DIGGER_COLORS[i % DIGGER_COLORS.length]!,
      stagger: i % 2,
    }));
  }, [diggers, ringOfFireAt, laneA, laneB]);

  // Camera.
  const targetY = (() => {
    if (follow === 'core') return layerTop(LAYER_COUNT - 1) + STRIP_H / 2;
    if (follow === 'deepest') return Math.max(SURFACE_Y, ...placed.map((d) => d.y));
    return placed.find((d) => d.id === follow)?.y ?? SURFACE_Y;
  })();
  const midY = (() => {
    const ys = placed.map((d) => d.y).sort((a, b) => a - b);
    return ys[Math.floor(ys.length / 2)] ?? SURFACE_Y;
  })();
  // With a tour, look at the middle of the pack first, then glide on to the target.
  const stop = `${Math.round(targetY)}|${Math.round(midY)}`;
  const [toured, setToured] = useState<string | null>(null);
  const needsTour = tour && Math.abs(midY - targetY) >= 8;
  useEffect(() => {
    if (!needsTour) return;
    const t = setTimeout(() => setToured(stop), DIG_MS * 0.6);
    return () => clearTimeout(t);
  }, [needsTour, stop]);
  const camY = needsTour && toured !== stop ? midY : targetY;

  const worldW = STRIP_W * k;
  const worldH = WORLD_H * k;
  const top = -Math.min(Math.max(-vh * headroom, camY * k - vh * focus), Math.max(0, worldH - vh));
  const meX = me ? placed.find((d) => d.id === me)?.x : undefined;
  const left =
    meX !== undefined ? Math.min(0, Math.max(vw - worldW, vw / 2 - meX * k)) : Math.round((vw - worldW) / 2);

  return (
    <div className="dig-bg" aria-hidden>
      <div
        className="dig-world"
        style={{ width: worldW, height: worldH, transform: `translate(${left}px, ${Math.round(top)}px)` }}
      >
        <div className="dig-sky" />
        {LAYERS.map((layer, i) => (
          <div key={layer.name} className={`dig-layer l${i + 1}`} style={{ top: layerTop(i) * k }}>
            <img src={stripUrl(i)} width={worldW} height={STRIP_H * k} alt="" draggable={false} />
            {i < LAYER_COUNT - 1 && (
              <img src={dirtUrl(i)} width={worldW} height={DIRT_H * k} alt="" draggable={false} />
            )}
            <div className="dig-label" style={{ fontSize: Math.max(13, k * 2.4) }}>
              <span className="dig-label-n">{i + 1}</span> {layer.name}
              <em>{layer.caption}</em>
            </div>
          </div>
        ))}
        {placed.map((d) => (
          <div
            key={`t-${d.id}`}
            className="dig-tunnel"
            style={{
              left: d.x * k - (DIGGER_W * s * 0.6) / 2,
              top: SURFACE_Y * k,
              width: DIGGER_W * s * 0.6,
              height: Math.max(0, (d.y - SURFACE_Y) * k),
            }}
          />
        ))}
        {placed.map((d) => (
          <DiggerBox
            key={d.id}
            className={`digger${d.id === me ? ' me' : ''}`}
            style={{ left: d.x * k - (DIGGER_W * s) / 2, top: d.y * k - DIGGER_H * s }}
          >
            {names && (
              <span
                className="digger-name"
                style={{ borderColor: d.color, transform: `translate(-50%, ${-d.stagger * 1.6}em)` }}
              >
                {d.name}
              </span>
            )}
            <DiggerSprite color={d.color} scale={s} />
          </DiggerBox>
        ))}
      </div>
    </div>
  );
}

/** Swings the pick (class "digging") while the box is sliding to a new depth. */
function DiggerBox({
  className,
  style,
  children,
}: {
  className: string;
  style: CSSProperties;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const on = (e: TransitionEvent) => e.propertyName === 'top' && el.classList.add('digging');
    const off = (e: TransitionEvent) => e.propertyName === 'top' && el.classList.remove('digging');
    el.addEventListener('transitionrun', on);
    el.addEventListener('transitionend', off);
    el.addEventListener('transitioncancel', off);
    return () => {
      el.removeEventListener('transitionrun', on);
      el.removeEventListener('transitionend', off);
      el.removeEventListener('transitioncancel', off);
    };
  }, []);
  return (
    <div ref={ref} className={className} style={style}>
      {children}
    </div>
  );
}
