import type { ReactNode } from 'react';

/**
 * Our digger: a little miner with a hard-hat lamp and a pickaxe, drawn as pixel rects
 * so it scales crisply and takes the player's color. Two frames (pick up / pick down)
 * alternate while digging (see .digger.digging in styles.css).
 *
 * Key: H hat, L lamp, S skin, E eye, B body (player color), D pants, K boots,
 *      W wood handle, M metal pick head.
 */
const FRAME_UP = [
  '.......MMM.',
  '...HHH..WM.',
  '..HHHHL.W..',
  '..SSSS..W..',
  '..SESE..W..',
  '..SSSS.W...',
  '.BBBBBBS...',
  '.BBBBBB....',
  '.SBBBB.....',
  '..DDDD.....',
  '..D..D.....',
  '.KK..KK....',
];
const FRAME_DOWN = [
  '...........',
  '...HHH.....',
  '..HHHHL....',
  '..SSSS.....',
  '..SESE.....',
  '..SSSS.....',
  '.BBBBBBSW..',
  '.BBBBBB..W.',
  '.SBBBB....W',
  '..DDDD...MW',
  '..D..D..MM.',
  '.KK..KK....',
];
export const DIGGER_W = 11;
export const DIGGER_H = 12; // rows per frame

const FIXED: Record<string, string> = {
  H: '#f5c518',
  L: '#fff6b0',
  S: '#f0c090',
  E: '#1a1a22',
  D: '#2a3050',
  K: '#3a2418',
  W: '#a0703a',
  M: '#c3cad2',
};

function Frame({ rows, color, className }: { rows: string[]; color: string; className: string }) {
  const rects: ReactNode[] = [];
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === '.') return;
      rects.push(
        <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} fill={ch === 'B' ? color : FIXED[ch]} />,
      );
    }),
  );
  return <g className={className}>{rects}</g>;
}

export function DiggerSprite({ color, scale }: { color: string; scale: number }) {
  return (
    <svg
      width={DIGGER_W * scale}
      height={DIGGER_H * scale}
      viewBox={`0 0 ${DIGGER_W} ${DIGGER_H}`}
      shapeRendering="crispEdges"
      aria-hidden
    >
      <Frame rows={FRAME_UP} color={color} className="frame-up" />
      <Frame rows={FRAME_DOWN} color={color} className="frame-down" />
    </svg>
  );
}
