// Layer 8: Ring of Fire. Daytime in Nilsson's backyard, a stone-lined ring of
// 8th-grade school supplies on fire, a helicopter in the distance.
import { canvas } from '../lib/png.mjs';

export const name = 'l8-ring-of-fire';

export const palette = {
  sky: '5fb4e8',
  skyL: '9fd4f2',
  sun: 'ffe066',
  cloud: 'ffffff',
  heli: '3a3c46',
  rotor: '6a6c76',
  heliR: 'ff3030',
  fence: 'e4e7ea',
  fenceD: 'b9bfc6',
  fenceGlow: 'f6dcc0',
  grass: '5fae4e',
  grassD: '3f8a3a',
  grassL: '8fd16a',
  burnt: '4a4030',
  ash: '8a8478',
  stone: '8a8a90',
  stoneD: '5a5a62',
  stoneL: 'b8b0a8',
  f1: 'fff2a0',
  f2: 'f5a020',
  f3: 'e0402a',
  smoke: '9a9aa0',
  smokeL: 'c8c8cc',
  paper: 'fbfaf4',
  paperLine: '7aa0e0',
  paperM: 'e05a5a',
  char: '2a2020',
  pencil: 'e8c030',
  eraser: 'f08aa0',
  lead: '2a2020',
  note: '3a6ad0',
  spiral: 'c3cad2',
  ruler: 'd8b07a',
  calc: '3a3a44',
  calcKey: 'c8ccd4',
  calcScr: '9ac89a',
  scis: 'c3cad2',
  scisH: 'd04a4a',
  glue: 'f4f1ea',
  glueCap: 'f08a2a',
  crayBox: '3aa050',
  crayY: 'f5d04a',
  cray1: 'e0402a',
  cray2: '4a7ae0',
  cray3: '9a4ad0',
  folderG: '4fae5a',
  folderP: '9a5ad0',
  binder: '6a3a9a',
  ring: 'c3cad2',
  protr: 'a8d8f0',
};

export function draw() {
  const { g, set, rect, w: W, h: H } = canvas(160, 40, (y) => (y < 6 ? 'sky' : 'skyL'));

  // sky, sun, clouds, helicopter
  for (let x = 0; x < W; x++) {
    if (x % 2 === 0) set(x, 6, 'sky');
    if (x % 4 === 1) set(x, 5, 'skyL');
    if (x % 4 === 3) set(x, 7, 'sky');
  }
  for (let y = 0; y <= 8; y++)
    for (let x = 8; x <= 20; x++) if ((x - 14) ** 2 + (y - 4) ** 2 <= 13) set(x, y, 'sun');
  [
    [34, 3, 12],
    [146, 2, 8],
  ].forEach(([cx, cy, w]) => {
    rect(cx, cy, cx + w, cy + 1, 'cloud');
    rect(cx + 2, cy - 1, cx + w - 3, cy - 1, 'cloud');
  });
  rect(118, 2, 140, 2, 'rotor');
  set(129, 3, 'rotor');
  rect(124, 4, 132, 6, 'heli');
  rect(123, 5, 123, 6, 'heli');
  rect(125, 4, 127, 4, 'skyL');
  rect(133, 5, 141, 5, 'heli');
  rect(141, 3, 141, 7, 'rotor');
  rect(125, 7, 131, 7, 'rotor');
  set(124, 7, 'rotor');
  set(132, 7, 'rotor');
  set(141, 5, 'heliR');

  // Nilsson's white fence, warm light behind the fire, grass
  rect(0, 12, W - 1, 25, 'fence');
  for (let x = 0; x < W; x++) {
    if (x % 4 === 3) for (let y = 12; y <= 25; y++) set(x, y, 'fenceD');
    set(x, 12, 'fenceD');
    set(x, 19, 'fenceD');
  }
  for (let x = 1; x < W; x += 4) set(x, 11, 'fence');
  for (let y = 13; y <= 25; y++)
    for (let x = 52; x <= 108; x++) {
      const d = ((x - 80) / 28) ** 2 + ((y - 26) / 10) ** 2;
      if (d <= 1 && g[y][x] === 'fence' && (d < 0.5 || (x + y) % 2 === 0)) set(x, y, 'fenceGlow');
    }
  rect(0, 26, W - 1, H - 1, 'grass');
  for (let x = 0; x < W; x++)
    for (let y = 26; y < H; y++) {
      if ((x * 5 + y * 11) % 9 === 0) set(x, y, 'grassD');
      else if ((x * 3 + y * 7) % 13 === 0) set(x, y, 'grassL');
    }

  // the ring: scorched ground, stones, supplies, flames
  const cx = 80,
    cy = 32;
  const ring = (rx, ry, n) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return [Math.round(cx + rx * Math.cos(a)), Math.round(cy + ry * Math.sin(a)), Math.sin(a)];
    });
  for (let y = cy - 5; y <= cy + 5; y++)
    for (let x = cx - 26; x <= cx + 26; x++) {
      const d = ((x - cx) / 25) ** 2 + ((y - cy) / 4.6) ** 2;
      if (d <= 1) set(x, y, (x * 3 + y) % 5 === 0 ? 'ash' : 'burnt');
    }
  const stoneRing = ring(29, 6.2, 96);
  const drawStones = (side) =>
    stoneRing.forEach(([x, y, s], i) => {
      if (s < 0 !== (side === 'back')) return;
      set(x, y, i % 3 === 0 ? 'stoneL' : i % 3 === 1 ? 'stone' : 'stoneD');
      set(x, y + 1, 'stoneD');
    });

  const kinds = [
    'paper',
    'calc',
    'pencil',
    'folderG',
    'paper',
    'crayons',
    'ruler',
    'glue',
    'paper',
    'scissors',
    'note',
    'markers',
    'paper',
    'binder',
    'pencil',
    'eraserB',
    'paper',
    'protractor',
    'folderP',
    'note',
  ];
  const spots = ring(23, 4, kinds.length).map((p, i) => [...p, kinds[i], i]);
  const item = (x, y, kind, i) => {
    x -= 2;
    switch (kind) {
      case 'paper':
        rect(x, y - 2, x + 4, y, 'paper');
        rect(x, y - 1, x + 4, y - 1, 'paperLine');
        rect(x + 1, y - 2, x + 1, y, 'paperM');
        set(i % 2 ? x + 4 : x, i % 2 ? y : y - 2, 'char');
        break;
      case 'pencil':
        set(x - 1, y, 'eraser');
        rect(x, y, x + 4, y, 'pencil');
        set(x + 5, y, 'lead');
        break;
      case 'note':
        rect(x, y - 1, x + 4, y, 'note');
        for (let k = 0; k <= 4; k += 2) set(x + k, y - 2, 'spiral');
        break;
      case 'ruler':
        rect(x, y, x + 5, y, 'ruler');
        set(x + 1, y, 'char');
        set(x + 3, y, 'char');
        set(x + 5, y, 'char');
        break;
      case 'calc':
        rect(x, y - 2, x + 3, y, 'calc');
        rect(x + 1, y - 2, x + 2, y - 2, 'calcScr');
        set(x + 1, y, 'calcKey');
        set(x + 3, y - 1, 'calcKey');
        set(x + 2, y, 'calcKey');
        break;
      case 'scissors':
        set(x, y - 1, 'scisH');
        set(x, y, 'scisH');
        set(x + 1, y, 'scisH');
        rect(x + 2, y - 1, x + 5, y - 1, 'scis');
        set(x + 4, y, 'scis');
        break;
      case 'glue':
        rect(x, y, x + 3, y, 'glue');
        set(x + 4, y, 'glueCap');
        set(x + 5, y, 'glueCap');
        break;
      case 'crayons':
        rect(x, y - 1, x + 4, y, 'crayBox');
        rect(x + 1, y - 1, x + 3, y - 1, 'crayY');
        set(x + 1, y - 2, 'cray1');
        set(x + 2, y - 2, 'cray2');
        set(x + 3, y - 2, 'cray3');
        break;
      case 'markers':
        rect(x, y - 1, x + 4, y - 1, 'cray1');
        rect(x, y, x + 4, y, 'cray2');
        set(x + 4, y - 1, 'char');
        set(x + 4, y, 'char');
        break;
      case 'folderG':
        rect(x, y - 1, x + 5, y, 'folderG');
        set(x + 1, y - 2, 'folderG');
        set(x + 2, y - 2, 'folderG');
        set(x + 5, y, 'char');
        break;
      case 'folderP':
        rect(x, y - 1, x + 5, y, 'folderP');
        set(x + 3, y - 2, 'folderP');
        set(x + 4, y - 2, 'folderP');
        break;
      case 'binder':
        rect(x, y - 2, x + 5, y, 'binder');
        for (let k = 0; k <= 2; k++) set(x, y - k, 'ring');
        set(x + 3, y - 1, 'paper');
        break;
      case 'eraserB':
        rect(x, y - 1, x + 2, y, 'eraser');
        break;
      case 'protractor':
        rect(x + 1, y - 1, x + 4, y - 1, 'protr');
        rect(x, y, x + 5, y, 'protr');
        set(x + 2, y, 'char');
        break;
    }
  };
  const flame = (x, y, i) => {
    const h = 4 + ((i * 5) % 4);
    for (let k = 1; k <= h; k++) {
      const yy = y - 1 - k,
        sway = k > h * 0.7 ? (i % 2 ? 1 : -1) : 0;
      set(x + sway, yy, k <= h * 0.35 ? 'f1' : k <= h * 0.7 ? 'f2' : 'f3');
      if (k <= h * 0.45) set(x + 1, yy, k <= h * 0.2 ? 'f1' : 'f2');
    }
  };
  const back = spots.filter((p) => p[2] < 0),
    front = spots.filter((p) => p[2] >= 0);
  drawStones('back');
  back.forEach(([x, y, , k, i]) => item(x, y, k, i));
  back.forEach(([x, y, , , i]) => {
    if (i % 2 === 0) flame(x + 1, y, i);
  });
  front.forEach(([x, y, , k, i]) => item(x, y, k, i));
  front.forEach(([x, y, , , i]) => {
    if (i % 2 === 1) flame(x + 3, y - 1, i);
  });
  drawStones('front');

  // smoke drifting up and right
  [
    [78, 19],
    [79, 18],
    [80, 17],
    [80, 16],
    [81, 15],
    [82, 14],
    [83, 13],
    [84, 12],
    [85, 11],
    [87, 10],
    [88, 9],
    [90, 8],
    [92, 7],
    [67, 21],
    [68, 19],
    [69, 18],
    [70, 16],
    [71, 15],
    [93, 20],
    [94, 18],
    [95, 17],
    [96, 15],
    [97, 14],
  ].forEach(([x, y], i) => {
    set(x, y, i % 2 ? 'smoke' : 'smokeL');
    set(x + 1, y, 'smokeL');
  });

  return g;
}
