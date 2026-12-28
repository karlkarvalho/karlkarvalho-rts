// The faces that can be sent in a match: little warriors, drawn here so that they are the same on every phone.

import type { Face } from '../../net/protocol';
import { el } from './dom';

const INK = '#3a2315', line = (d: string, w = 2): string => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dot = (x: number, y: number, r = 1.9): string => `<ellipse cx="${x}" cy="${y}" rx="${r * 0.85}" ry="${r}" fill="${INK}"/>`, eyes = dot(11, 20.5) + dot(21, 20.5);
const smile = 'M10.5 24.5c1.5 3.2 9.5 3.2 11 0';
const drop = (x: number, y: number): string => `<path d="M${x} ${y}c-2.2 3-2.6 4-2.6 5.2a2.6 2.6 0 0 0 5.2 0c0-1.2-.4-2.2-2.6-5.2Z" fill="#5cb8ff" stroke="#2f7fc4" stroke-width=".8"/>`;
const grin = `<path d="M9.5 23.5h13c0 4-2.7 6.3-6.5 6.3s-6.5-2.3-6.5-6.3Z" fill="#7a1f1a" stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"/><path d="M10.5 24h11v1.7h-11Z" fill="#fff"/>`;

/** What sets each apart, over the same head. `skin` when it changes colour. */
const FEATURES: Record<Face, { over: string; skin?: string }> = {
  happy: { over: eyes + line(smile) + '<circle cx="8.3" cy="24.2" r="1.9" fill="#ff9d7a"/><circle cx="23.7" cy="24.2" r="1.9" fill="#ff9d7a"/>' },
  laugh: { over: line('M8.5 19l4 1.7-4 1.7M23.5 19l-4 1.7 4 1.7') + grin + drop(5.5, 20.5) + drop(26.5, 20.5) },
  wow: { over: `<circle cx="11" cy="20" r="3.1" fill="#fff"/><circle cx="21" cy="20" r="3.1" fill="#fff"/>${dot(11, 20, 1.5)}${dot(21, 20, 1.5)}<ellipse cx="16" cy="27" rx="2.5" ry="3" fill="#7a1f1a" stroke="${INK}" stroke-width="1.2"/>` },
  sad: { over: dot(11, 21.3) + dot(21, 21.3) + line('M8 19.2l4-1.7M24 19.2l-4-1.7', 1.7) + line('M11.5 28c1.5-2.7 7.5-2.7 9 0') + drop(23.3, 22.5) },
  angry: { skin: '#ff8a66', over: dot(11, 21.5) + dot(21, 21.5) + line('M7.5 17.8l5.5 2.5M24.5 17.8L19 20.3', 2.3) + `<path d="M10.5 25h11v3.6h-11Z" fill="#fff" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>` + line('M14.2 25v3.6M17.8 25v3.6', 1.1) },
  cool: { over: dot(11, 20.8) + line('M18.5 21h5') + line('M8 18.3l4.5-.6M19.5 17.3l4.5 1.2', 1.7) + line('M12 26.3c3.5 1 7 .3 9-2.3') },
  scared: { skin: '#cfe3ee', over: `<circle cx="11" cy="20.3" r="2.9" fill="#fff" stroke="${INK}" stroke-width="1"/><circle cx="21" cy="20.3" r="2.9" fill="#fff" stroke="${INK}" stroke-width="1"/>${dot(11, 20.3, 1)}${dot(21, 20.3, 1)}` + line('M9.5 27l2.2-1.7 2.2 1.7 2.1-1.7 2.1 1.7 2.2-1.7 2.2 1.7', 1.7) + drop(27, 15.5) },
  clap: { over: line('M8.8 20.8c.8-1.9 3.6-1.9 4.4 0M18.8 20.8c.8-1.9 3.6-1.9 4.4 0') + line('M9.5 24c1.3 2.5 6 3 8.5 1.5') + `<g stroke="${INK}" stroke-width="1.2" stroke-linejoin="round"><rect x="17.5" y="22.5" width="5.5" height="9.5" rx="2.6" fill="#ffc98f" transform="rotate(-24 20 27)"/><rect x="22.5" y="22.5" width="5.5" height="9.5" rx="2.6" fill="#ffe4c0" transform="rotate(20 25 27)"/></g>` + '<path d="M22.7 20.700v-2.500M26.5 21.300l1.5-2.100M29.2 24l2-.8" stroke="#ffcf3d" stroke-width="1.7" stroke-linecap="round"/>' },
};

/** A face under a helmet of the colour of whoever sends it. */
export function face(what: Face, color: string): HTMLSpanElement {
  const { over, skin = '#ffd9a8' } = FEATURES[what], e = el('span', 'face'); e.setAttribute('aria-hidden', 'true'); e.style.setProperty('--helm', color);
  e.innerHTML = `<svg viewBox="0 0 32 33"><g stroke="${INK}" stroke-width="1.3" stroke-linejoin="round"><circle cx="16" cy="20" r="11.3" fill="${skin}"/><path d="M4 16.5C4 8.5 9 4 16 4s12 4.5 12 12.5Z" fill="var(--helm)"/><path d="M16 4v10" stroke="#fff8" stroke-width="2"/><rect x="3" y="13.7" width="26" height="3.6" rx="1.8" fill="#dfe6ec"/><circle cx="16" cy="3.2" r="2" fill="#ffcf3d"/></g>${over}</svg>`;
  return e;
}
