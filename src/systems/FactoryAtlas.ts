import Phaser from 'phaser';
import { Dir, ItemId } from './Factory';
import { TILE_SIZE } from './worldData';

export const FACTORY_ATLAS_KEY = 'veinforge-factory-atlas';

const FRAME = TILE_SIZE;
const COLS = 16;

const PALETTE = {
  chassis: '#1a1c1f',
  chassisMid: '#2a2e33',
  steel: '#8b949e',
  steelHi: '#c5ced6',
  orange: '#f15a22',
  orangeDark: '#b83c12',
  hazard: '#f0c419',
  black: '#0c0d0f',
  ledOff: '#3a4038',
  ledOn: '#5dff7a',
  ledWarn: '#ffc14a',
  ledHot: '#ff5a2a',
  molten: '#ff7a1a',
  moltenHi: '#ffe08a',
};

const ITEM_COLORS = ['#000000', '#b87333', '#c0c6ce', '#d4843e', '#d8dde3', '#cd7f32', '#8b5a2b', '#e0a050'];

export const AtlasFrame = {
  belt: (dir: number, frame: number, stalled: boolean) => `belt-${dir}-${frame}-${stalled ? 1 : 0}`,
  splitter: (dir: number, stalled: boolean) => `split-${dir}-${stalled ? 1 : 0}`,
  underground: (dir: number, inbound: boolean) => `ug-${dir}-${inbound ? 1 : 0}`,
  smelter: (state: 'idle' | 'hot' | 'work') => `smelt-${state}`,
  inserter: 'inserter',
  arm: 'arm',
  container: (filled: boolean) => `chest-${filled ? 1 : 0}`,
  assembler: (active: boolean) => `asm-${active ? 1 : 0}`,
  item: (item: number) => `item-${item}`,
  overlay: (name: string) => `ov-${name}`,
} as const;

export function ensureFactoryAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(FACTORY_ATLAS_KEY)) return;

  const rows = 14;
  const texture = scene.textures.createCanvas(FACTORY_ATLAS_KEY, COLS * FRAME, rows * FRAME);
  if (!texture) return;
  const ctx = texture.context;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, texture.width, texture.height);

  let index = 0;
  const stamp = (name: string, draw: (x: number, y: number) => void) => {
    const x = (index % COLS) * FRAME;
    const y = Math.floor(index / COLS) * FRAME;
    draw(x, y);
    texture.add(name, 0, x, y, FRAME, FRAME);
    index++;
  };

  for (let stalled = 0; stalled < 2; stalled++) {
    for (let dir = 0; dir < 4; dir++) {
      for (let frame = 0; frame < 4; frame++) {
        stamp(AtlasFrame.belt(dir, frame, stalled === 1), (x, y) => drawBelt(ctx, x, y, dir, frame, stalled === 1));
      }
    }
  }
  for (let stalled = 0; stalled < 2; stalled++) {
    for (let dir = 0; dir < 4; dir++) {
      stamp(AtlasFrame.splitter(dir, stalled === 1), (x, y) => drawSplitter(ctx, x, y, dir, stalled === 1));
    }
  }
  for (let inbound = 0; inbound < 2; inbound++) {
    for (let dir = 0; dir < 4; dir++) {
      stamp(AtlasFrame.underground(dir, inbound === 1), (x, y) => drawUnderground(ctx, x, y, dir, inbound === 1));
    }
  }
  stamp(AtlasFrame.smelter('idle'), (x, y) => drawSmelter(ctx, x, y, 'idle'));
  stamp(AtlasFrame.smelter('hot'), (x, y) => drawSmelter(ctx, x, y, 'hot'));
  stamp(AtlasFrame.smelter('work'), (x, y) => drawSmelter(ctx, x, y, 'work'));
  stamp(AtlasFrame.inserter, (x, y) => drawInserter(ctx, x, y));
  stamp(AtlasFrame.arm, (x, y) => drawArm(ctx, x, y));
  stamp(AtlasFrame.container(false), (x, y) => drawContainer(ctx, x, y, false));
  stamp(AtlasFrame.container(true), (x, y) => drawContainer(ctx, x, y, true));
  stamp(AtlasFrame.assembler(false), (x, y) => drawAssembler(ctx, x, y, false));
  stamp(AtlasFrame.assembler(true), (x, y) => drawAssembler(ctx, x, y, true));
  for (let item = ItemId.CopperOre; item <= ItemId.BronzePickaxe; item++) {
    stamp(AtlasFrame.item(item), (x, y) => drawItem(ctx, x, y, item));
  }
  stamp(AtlasFrame.overlay('bar'), (x, y) => {
    ctx.fillStyle = PALETTE.hazard;
    ctx.fillRect(x + 2, y + 2, FRAME - 4, 2);
  });
  stamp(AtlasFrame.overlay('spark'), (x, y) => {
    ctx.fillStyle = PALETTE.hazard;
    ctx.fillRect(x + 9, y + 6, 2, 2);
    ctx.fillRect(x + 6, y + 10, 2, 2);
    ctx.fillRect(x + 12, y + 11, 2, 2);
    ctx.fillStyle = PALETTE.moltenHi;
    ctx.fillRect(x + 9, y + 9, 2, 2);
  });
  stamp(AtlasFrame.overlay('smoke'), (x, y) => {
    ctx.fillStyle = 'rgba(180,180,180,0.7)';
    ctx.beginPath();
    ctx.arc(x + 10, y + 8, 3, 0, Math.PI * 2);
    ctx.arc(x + 8, y + 11, 2.4, 0, Math.PI * 2);
    ctx.fill();
  });
  stamp(AtlasFrame.overlay('pulse'), (x, y) => {
    ctx.strokeStyle = PALETTE.orange;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 4, y + 4, FRAME - 8, FRAME - 8);
  });
  stamp(AtlasFrame.overlay('molten'), (x, y) => {
    ctx.fillStyle = PALETTE.molten;
    ctx.beginPath();
    ctx.arc(x + FRAME / 2, y + FRAME / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.moltenHi;
    ctx.beginPath();
    ctx.arc(x + FRAME / 2, y + FRAME / 2 - 1, 2, 0, Math.PI * 2);
    ctx.fill();
  });

  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

function chamfer(ctx: CanvasRenderingContext2D, x: number, y: number, fill: string, stroke: string) {
  ctx.beginPath();
  ctx.moveTo(x + 3, y + 1);
  ctx.lineTo(x + FRAME - 3, y + 1);
  ctx.lineTo(x + FRAME - 1, y + 3);
  ctx.lineTo(x + FRAME - 1, y + FRAME - 3);
  ctx.lineTo(x + FRAME - 3, y + FRAME - 1);
  ctx.lineTo(x + 3, y + FRAME - 1);
  ctx.lineTo(x + 1, y + FRAME - 3);
  ctx.lineTo(x + 1, y + 3);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function hazard(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  ctx.fillStyle = PALETTE.hazard;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = PALETTE.black;
  for (let i = 0; i < w; i += 3) ctx.fillRect(x + i, y, 1, h);
}

function led(ctx: CanvasRenderingContext2D, x: number, y: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 1.3, 0, Math.PI * 2);
  ctx.fill();
}

function drawBelt(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, frame: number, stalled: boolean) {
  chamfer(ctx, x, y, stalled ? '#3a2220' : PALETTE.chassis, PALETTE.steel);
  const horizontal = dir === Dir.East || dir === Dir.West;
  ctx.fillStyle = PALETTE.orange;
  if (horizontal) {
    ctx.fillRect(x + 1, y + 2, FRAME - 2, 2);
    ctx.fillRect(x + 1, y + FRAME - 4, FRAME - 2, 2);
    ctx.fillStyle = PALETTE.black;
    ctx.fillRect(x + 3, y + 5, FRAME - 6, FRAME - 10);
  } else {
    ctx.fillRect(x + 2, y + 1, 2, FRAME - 2);
    ctx.fillRect(x + FRAME - 4, y + 1, 2, FRAME - 2);
    ctx.fillStyle = PALETTE.black;
    ctx.fillRect(x + 5, y + 3, FRAME - 10, FRAME - 6);
  }
  ctx.strokeStyle = stalled ? '#8a6a3a' : PALETTE.hazard;
  ctx.lineWidth = 1;
  const shift = frame * 1.5;
  if (horizontal) {
    for (let i = 0; i < 4; i++) {
      const cx = x + 4 + ((i * 4 + shift) % 14);
      const tip = dir === Dir.East ? 2 : -2;
      ctx.beginPath();
      ctx.moveTo(cx, y + 7);
      ctx.lineTo(cx + tip, y + FRAME / 2);
      ctx.lineTo(cx, y + FRAME - 7);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const cy = y + 4 + ((i * 4 + shift) % 14);
      const tip = dir === Dir.South ? 2 : -2;
      ctx.beginPath();
      ctx.moveTo(x + 7, cy);
      ctx.lineTo(x + FRAME / 2, cy + tip);
      ctx.lineTo(x + FRAME - 7, cy);
      ctx.stroke();
    }
  }
}

function drawSplitter(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, stalled: boolean) {
  chamfer(ctx, x, y, stalled ? '#3a2220' : PALETTE.chassisMid, PALETTE.orange);
  hazard(ctx, x + 4, y + 2, FRAME - 8, 2);
  ctx.fillStyle = PALETTE.black;
  ctx.fillRect(x + 5, y + 5, FRAME - 10, FRAME - 10);
  ctx.fillStyle = PALETTE.hazard;
  port(ctx, x, y, dir);
  ctx.fillStyle = PALETTE.orange;
  port(ctx, x, y, (dir + 3) & 3);
  port(ctx, x, y, (dir + 1) & 3);
  led(ctx, x + FRAME - 4, y + 4, stalled ? PALETTE.ledWarn : PALETTE.ledOn);
}

function port(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number) {
  if (dir === Dir.East) ctx.fillRect(x + FRAME - 3, y + FRAME / 2 - 2, 2, 4);
  else if (dir === Dir.West) ctx.fillRect(x + 1, y + FRAME / 2 - 2, 2, 4);
  else if (dir === Dir.South) ctx.fillRect(x + FRAME / 2 - 2, y + FRAME - 3, 4, 2);
  else ctx.fillRect(x + FRAME / 2 - 2, y + 1, 4, 2);
}

function drawUnderground(ctx: CanvasRenderingContext2D, x: number, y: number, dir: number, inbound: boolean) {
  chamfer(ctx, x, y, PALETTE.chassis, PALETTE.steelHi);
  ctx.fillStyle = PALETTE.orangeDark;
  if (dir === Dir.East || dir === Dir.West) {
    ctx.fillRect(x + 2, y + 2, FRAME - 4, 3);
    ctx.fillRect(x + 2, y + FRAME - 5, FRAME - 4, 3);
  } else {
    ctx.fillRect(x + 2, y + 2, 3, FRAME - 4);
    ctx.fillRect(x + FRAME - 5, y + 2, 3, FRAME - 4);
  }
  ctx.fillStyle = PALETTE.black;
  ctx.fillRect(x + 5, y + 5, FRAME - 10, FRAME - 10);
  ctx.strokeStyle = PALETTE.hazard;
  ctx.beginPath();
  ctx.arc(x + FRAME / 2, y + FRAME / 2, 4, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.steel;
  if (dir === Dir.East) ctx.fillRect(inbound ? x + FRAME - 4 : x + 1, y + 5, 3, FRAME - 10);
  else if (dir === Dir.West) ctx.fillRect(inbound ? x + 1 : x + FRAME - 4, y + 5, 3, FRAME - 10);
  else if (dir === Dir.South) ctx.fillRect(x + 5, inbound ? y + FRAME - 4 : y + 1, FRAME - 10, 3);
  else ctx.fillRect(x + 5, inbound ? y + 1 : y + FRAME - 4, FRAME - 10, 3);
  led(ctx, x + 4, y + 4, PALETTE.ledOn);
}

function drawSmelter(ctx: CanvasRenderingContext2D, x: number, y: number, state: 'idle' | 'hot' | 'work') {
  chamfer(ctx, x, y, PALETTE.chassis, state === 'idle' ? PALETTE.steel : PALETTE.orange);
  hazard(ctx, x + 3, y + FRAME - 4, FRAME - 6, 2);
  ctx.fillStyle = PALETTE.chassisMid;
  ctx.fillRect(x + 3, y + 3, FRAME - 8, FRAME - 8);
  ctx.fillStyle = PALETTE.black;
  ctx.fillRect(x + 5, y + 5, FRAME - 12, FRAME - 11);
  if (state !== 'idle') {
    ctx.fillStyle = PALETTE.molten;
    ctx.beginPath();
    ctx.arc(x + FRAME / 2 - 1, y + FRAME / 2, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.moltenHi;
    ctx.beginPath();
    ctx.arc(x + FRAME / 2 - 1, y + FRAME / 2 - 1, 2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.steel;
  ctx.fillRect(x + FRAME - 5, y + 4, 2, FRAME - 9);
  led(ctx, x + 4, y + 4, state === 'work' ? PALETTE.ledHot : state === 'hot' ? PALETTE.ledWarn : PALETTE.ledOff);
}

function drawInserter(ctx: CanvasRenderingContext2D, x: number, y: number) {
  chamfer(ctx, x + 2, y + 2, PALETTE.chassis, PALETTE.orange);
  hazard(ctx, x + 4, y + 4, 3, 3);
  ctx.fillStyle = PALETTE.hazard;
  ctx.beginPath();
  ctx.arc(x + FRAME / 2, y + FRAME / 2, 2, 0, Math.PI * 2);
  ctx.fill();
}

function drawArm(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.fillStyle = PALETTE.steelHi;
  ctx.fillRect(x + 3, y + FRAME / 2 - 1, 8, 2);
  ctx.fillStyle = PALETTE.orange;
  ctx.fillRect(x + 10, y + FRAME / 2 - 1, 7, 2);
  ctx.fillStyle = PALETTE.hazard;
  ctx.fillRect(x + 16, y + FRAME / 2 - 2, 3, 4);
}

function drawContainer(ctx: CanvasRenderingContext2D, x: number, y: number, filled: boolean) {
  chamfer(ctx, x + 1, y + 2, PALETTE.chassisMid, PALETTE.steel);
  hazard(ctx, x + 3, y + 3, FRAME - 6, 2);
  ctx.fillStyle = PALETTE.black;
  ctx.fillRect(x + 4, y + 8, FRAME - 8, FRAME - 12);
  led(ctx, x + FRAME - 4, y + 9, filled ? PALETTE.ledOn : PALETTE.ledOff);
}

function drawAssembler(ctx: CanvasRenderingContext2D, x: number, y: number, active: boolean) {
  chamfer(ctx, x, y, PALETTE.chassis, active ? PALETTE.orange : PALETTE.steel);
  hazard(ctx, x + 3, y + 2, FRAME - 6, 2);
  ctx.fillStyle = PALETTE.black;
  ctx.fillRect(x + 5, y + 7, FRAME - 10, FRAME - 12);
  ctx.strokeStyle = PALETTE.steelHi;
  ctx.beginPath();
  ctx.moveTo(x + 6, y + 9);
  ctx.lineTo(x + FRAME / 2, y + FRAME / 2);
  ctx.lineTo(x + FRAME - 6, y + 9);
  ctx.stroke();
  ctx.fillStyle = PALETTE.orange;
  ctx.beginPath();
  ctx.arc(x + FRAME / 2, y + FRAME / 2 + 1, 2, 0, Math.PI * 2);
  ctx.fill();
  led(ctx, x + FRAME - 4, y + 4, active ? PALETTE.ledOn : PALETTE.ledOff);
}

function drawItem(ctx: CanvasRenderingContext2D, x: number, y: number, item: number) {
  ctx.fillStyle = ITEM_COLORS[item] ?? '#ffffff';
  if (item === ItemId.Wood) ctx.fillRect(x + 6, y + 8, 8, 4);
  else if (item === ItemId.BronzePickaxe) {
    ctx.fillRect(x + 5, y + 9, 10, 2);
    ctx.fillRect(x + 9, y + 6, 2, 8);
  } else if (item === ItemId.CopperOre || item === ItemId.TinOre) ctx.fillRect(x + 7, y + 7, 6, 6);
  else ctx.fillRect(x + 6, y + 8, 8, 4);
  ctx.strokeStyle = PALETTE.black;
  ctx.strokeRect(x + 6, y + 7, 8, 6);
}
