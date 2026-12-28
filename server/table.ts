// The league table: people, from the database, and the cast, from the book, in one list where nothing says which is
// which: what is read of the people is kept for a while, and the cast is shown as it was then, so that both move
// together. It reads no clock.

import data from '../data/ranking.json' with { type: 'json' };
import type { Look } from '../src/net/look';
import type { Row } from '../src/net/protocol';
import type { Book } from './book';
import { leagueOf } from './rating';
import type { Listed, Rec, Store } from './store';

export interface Table {
  /** The head of the table, with no rows when it cannot be read, and the lines around whoever asks when they are below it; `me`: their place, null when they have none. */
  of(key: string): Promise<{ top: Row[]; near: Row[]; me: number | null }>;
  /** Drops what was read for somebody. */
  forget(key: string): void;
}

/** `id`: a person's key or the id of one of the cast, which only settles the order and never leaves the server. */
interface Line { id: string; name: string; look: Look; points: number }

const { top: head, around, fresh } = data.table;
const order = (a: Line, b: Line): number => b.points - a.points || a.name.localeCompare(b.name, 'pt') || a.id.localeCompare(b.id);
const person = ({ key, ...l }: Listed): Line => ({ id: key, ...l });
const row = (l: Line, pos: number, key: string): Row => ({ pos, name: l.name, look: { ...l.look }, league: leagueOf(l.points), points: l.points, ...(l.id === key ? { me: true as const } : {}) });

/** `now` is in seconds. */
export function createTable(store: Store, book: Book, now: () => number): Table {
  let read: { at: number; top: Promise<Listed[]>; cast: Line[] } | null = null;
  /** What was read for each reader below the head when they had those `points`, oldest first: who they were, how many were ahead, and who was beside them. */
  const answers = new Map<string, { at: number; points: number; cast: Line[]; got: Promise<[Rec | null, number, Awaited<ReturnType<Store['near']>>]> }>();
  const castNow = (): Line[] => book.cast.members.map(({ id, name, look, points }) => ({ id, name, look, points }));
  /** The database's own head, with one to spare for whoever asks; a failed read is not kept. */
  function people(): NonNullable<typeof read> {
    if (!read || now() - read.at >= fresh) {
      const mine = read = { at: now(), top: store.top(head + 1), cast: castNow() };
      mine.top.catch(() => { if (read === mine) read = null; });
    }
    return read;
  }
  function beside(key: string, points: number): NonNullable<ReturnType<typeof answers.get>> {
    for (const [k, a] of answers) { if (now() - a.at < fresh) break; answers.delete(k); }
    const kept = answers.get(key); if (kept?.points === points) return kept;
    answers.delete(key); // the new one goes last
    // Twice as many as are shown: those level with them come with those below, and may belong above.
    const mine = { at: now(), points, cast: castNow(), got: Promise.all([store.get(key), store.ahead(points), store.near(points, key, around * 2)]) };
    answers.set(key, mine); mine.got.catch(() => { if (answers.get(key) === mine) answers.delete(key); });
    return mine;
  }
  /** Without whoever asks, who is shown as the book has them, and whoever is still to be removed. */
  const others = (list: Listed[], key: string): Line[] => list.filter(l => l.key !== key && !book.forgotten.includes(l.key)).map(person);
  const own = (key: string, r: Rec | null): Line | null => r && r.counted >= data.placement ? { id: key, name: r.name, look: r.look, points: r.points } : null;

  /** The first of all, as the last reading of the head has them, and whoever asks. */
  async function lead(key: string, me: Line | null): Promise<Line[]> {
    const shown = people();
    return [...others(await shown.top, key), ...shown.cast, ...(me ? [me] : [])].sort(order).slice(0, head);
  }
  async function whole(key: string, me: Line | null, best: Line[]): ReturnType<Table['of']> {
    const top = best.map((l, i) => row(l, i + 1, key));
    if (!me) return { top, near: [], me: null };
    const listed = top.find(r => r.me);
    if (listed) return { top, near: [], me: listed.pos };
    const { cast, got } = beside(key, me.points), [kept, more, { above, below }] = await got;
    const first = (l: Line): boolean => order(l, me) < 0, level = others(below, key);
    // What the database has of them may be older, and higher, than what the book has.
    const stale = kept && kept.counted >= data.placement && kept.points > me.points ? 1 : 0;
    const before = more - stale + level.filter(first).length + cast.filter(first).length;
    // The head may be older than this: whoever it shows is not shown again, and no place in it goes to somebody it does not show.
    const headed = new Set(best.map(l => l.id)), lines = [...others(above, key), ...level, ...cast, me].filter(l => !headed.has(l.id)).sort(order), at = lines.indexOf(me);
    const from = Math.max(0, at - around), place = Math.max(head + 1 + at - from, 1 + before);
    return { top, near: lines.slice(from, at + around + 1).map((l, i) => row(l, place - at + from + i, key)), me: place };
  }

  return {
    async of(key) {
      const me = own(key, book.of(key));
      // Without the people there is no table: the cast alone would tell that every name in it is the computer.
      const best = await lead(key, me).catch(() => null); if (!best) return { top: [], near: [], me: null };
      return whole(key, me, best).catch(() => ({ top: best.map((l, i) => row(l, i + 1, key)), near: [], me: null }));
    },
    forget(key) { answers.delete(key); },
  };
}
