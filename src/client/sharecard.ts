// The picture of a finished match to send to friends: who won, large, and who lost below.

import type { Portraits } from './pictures';
import { PLAYER_COLORS } from './scene/paint';
import { T } from './strings';
import type { Summary } from './summary';

const W = 1080, H = 1350, FONT = "'Avenir Next', 'Segoe UI', Roboto, system-ui, sans-serif";

/** Draws the card, as a PNG file ready to share. `portrait` gives a unit or building in a player's colour. */
export async function drawCard(r: Summary, portrait: Portraits, where: string, /** The challenge of the day it was, and how it went. */ day?: { date: string; goal: string; says: string }): Promise<File> {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!, winners = r.players.filter(p => p.won), others = r.players.filter(p => !p.won);
  const write = (text: string, x: number, y: number, size: number, color: string, o: { align?: CanvasTextAlign; weight?: number; most?: number } = {}): number => {
    g.textAlign = o.align ?? 'center'; g.fillStyle = color; g.textBaseline = 'alphabetic';
    const set = (n: number): void => { g.font = `${o.weight ?? 800} ${n}px ${FONT}`; };
    set(size); const wide = g.measureText(text).width; if (o.most && wide > o.most) set(Math.floor(size * o.most / wide));
    g.fillText(text, x, y); return Math.min(wide, o.most ?? wide);
  };
  const box = (x: number, y: number, w: number, h: number, round: number, fill: string, edge = ''): void => { g.beginPath(); g.roundRect(x, y, w, h, round); g.fillStyle = fill; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 5; g.stroke(); } };
  const picture = async (kind: Parameters<Portraits>[0], player: number, x: number, y: number, side: number): Promise<void> => { g.drawImage(await portrait(kind, player), x - side / 2, y - side / 2, side, side); };

  // A golden sky behind the winner, dark wood below: the icon's own light.
  const sky = g.createRadialGradient(W / 2, 500, 60, W / 2, 500, 900); sky.addColorStop(0, '#ffe9a6'); sky.addColorStop(0.45, '#f0b43a'); sky.addColorStop(1, '#a8590f');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffffff2b';
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, d = Math.PI / 32; g.beginPath(); g.moveTo(W / 2, 500); g.lineTo(W / 2 + Math.cos(a - d) * 1500, 500 + Math.sin(a - d) * 1500); g.lineTo(W / 2 + Math.cos(a + d) * 1500, 500 + Math.sin(a + d) * 1500); g.fill(); }
  g.fillStyle = '#5f9e35'; g.beginPath(); g.ellipse(W / 2, 830, 900, 230, 0, 0, 7); g.fill();

  write(T.title, W / 2, 112, 84, '#4a260a', { weight: 900 });
  if (day) write(`${T.daily}, ${day.date}`, W / 2, 166, 38, '#4a260a', { weight: 800 });
  const stars = r.draw ? r.players : winners, first = stars[0];
  if (stars.length === 1) {
    await picture('castle', first.id, W / 2, 395, 540); await picture('knight', first.id, W / 2 - 330, 520, 330); await picture('archer', first.id, W / 2 + 320, 555, 270);
  } else for (const [i, p] of stars.entries()) { const x = W * (i + 0.5) / stars.length; await picture('castle', p.id, x, 410, Math.min(480, W / stars.length)); await picture('knight', p.id, x, 600, Math.min(270, W / stars.length)); }

  // The winner's ribbon, in their colours.
  const wide = Math.min(960, W / stars.length * 0.94), y = 690;
  for (const [i, p] of stars.entries()) { const x = W * (i + 0.5) / stars.length; box(x - wide / 2, y, wide, 124, 26, PLAYER_COLORS[p.id], '#fff3da'); g.save(); g.shadowColor = '#0009'; g.shadowBlur = 10; g.shadowOffsetY = 3; write(p.name, x, y + 85, stars.length > 2 ? 46 : 74, '#ffffff', { weight: 900, most: wide - 50 }); g.restore(); }
  box(40, 842, W - 80, 468, 34, '#2b1d13f2', '#8a6236');
  if (day) { write(day.goal, W / 2, 890, 34, '#fff3da', { most: W - 160 }); write(day.says, W / 2, 929, 32, '#ffd36a', { weight: 900, most: W - 160 }); }
  else write(r.draw ? T.draw : stars.length > 1 ? T.card.wonMany : T.card.won, W / 2, 912, 50, '#ffd36a', { weight: 900 });

  if (others.length) {
    const step = Math.min(330, (W - 140) / others.length);
    for (const [i, p] of others.entries()) {
      const x = W / 2 + (i - (others.length - 1) / 2) * step, w = step - 22;
      box(x - w / 2, 940, w, 154, 20, '#00000059', PLAYER_COLORS[p.id]);
      write(T.card.lost, x, 982, 26, '#cbb795', { weight: 700 }); write(p.name, x, 1034, 42, '#fff3da', { most: w - 30 }); write(`${p.points} ${T.points.toLowerCase()}`, x, 1076, 28, '#cbb795', { weight: 700 });
    }
  }
  const value = (k: Summary['rows'][number]['key']): string => String(stars.reduce((n, p) => n + r.rows.find(x => x.key === k)!.values[r.players.indexOf(p)], 0));
  const figures: [string, string][] = [[value('total'), T.points.toLowerCase()], [value('gathered'), T.card.gathered], [value('defeated'), T.card.defeated], [r.length, T.card.length]];
  figures.forEach(([n, what], i) => { const x = 40 + (W - 80) * (i + 0.5) / 4; write(n, x, 1176, 60, '#ffd36a', { weight: 900, most: 220 }); write(what, x, 1214, 26, '#cbb795', { weight: 700, most: 230 }); });
  write(where, W / 2, 1282, 28, '#fff3da', { weight: 700, most: W - 160 });
  const blob = await new Promise<Blob>((ok, no) => { c.toBlob(b => { if (b) ok(b); else no(new Error('no picture')); }, 'image/png'); });
  return new File([blob], 'tres-eras.png', { type: 'image/png' });
}
