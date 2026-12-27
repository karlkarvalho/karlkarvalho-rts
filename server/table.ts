// The league table: people, from the database, and the cast, from the book, in one list where nothing says which is
// which. It reads no clock.

import data from '../data/ranking.json' with { type: 'json' };
import type { Look } from '../src/net/look';
import type { Row } from '../src/net/protocol';
import type { Book } from './book';
import { leagueOf } from './rating';
import type { Listed, Rec, Store } from './store';

export interface Table {
  /** The head of the table, and the lines around whoever asks when they are below it; `me`: their place, null when they have none. */
  of(key: string): Promise<{ top: Row[]; near: Row[]; me: number | null }>;
}

/** `id`: a person's key or the id of one of the cast, which only settles the order and never leaves the server. */
interface Line { id: string; name: string; look: Look; points: number }

const { top: head, around, fresh } = data.table;
const order = (a: Line, b: Line): number => b.points - a.points || a.name.localeCompare(b.name, 'pt') || a.id.localeCompare(b.id);
const person = ({ key, ...l }: Listed): Line => ({ id: key, ...l });
const row = (l: Line, pos: number, key: string): Row => ({ pos, name: l.name, look: { ...l.look }, league: leagueOf(l.points), points: l.points, ...(l.id === key ? { me: true as const } : {}) });

/** `now` is in seconds. */
export function createTable(store: Store, book: Book, now: () => number): Table {
  let read: { at: number; top: Promise<Listed[]> } | null = null;
  /** The database's own head, with one to spare for whoever asks; a failed read is not kept. */
  function people(): Promise<Listed[]> {
    if (!read || now() - read.at >= fresh) {
      const mine = read = { at: now(), top: store.top(head + 1) };
      mine.top.catch(() => { if (read === mine) read = null; });
    }
    return read.top;
  }
  /** Without whoever asks, who is shown as the book has them, and whoever is still to be removed. */
  const others = (list: Listed[], key: string): Line[] => list.filter(l => l.key !== key && !book.forgotten.includes(l.key)).map(person);
  const rows = (list: Line[], key: string): Row[] => list.sort(order).slice(0, head).map((l, i) => row(l, i + 1, key));
  const own = (key: string, r: Rec | null): Line | null => r && r.counted >= data.placement ? { id: key, name: r.name, look: r.look, points: r.points } : null;

  async function whole(key: string): ReturnType<Table['of']> {
    const me = own(key, book.of(key)), cast: Line[] = book.cast.members;
    const top = rows([...others(await people(), key), ...cast, ...(me ? [me] : [])], key);
    if (!me) return { top, near: [], me: null };
    const listed = top.find(r => r.me);
    if (listed) return { top, near: [], me: listed.pos };
    const [kept, more, beside] = await Promise.all([
      store.get(key), store.ahead(me.points),
      // Twice as many as are shown: those level with them come with those below, and may belong above.
      store.near(me.points, key, around * 2),
    ]);
    const level = others(beside.below, key), lines = [...others(beside.above, key), ...level, ...cast, me].sort(order), at = lines.indexOf(me);
    // What the database has of them may be older, and higher, than what the book has.
    const stale = kept && kept.counted >= data.placement && kept.points > me.points ? 1 : 0;
    const before = more - stale + level.filter(l => l.points === me.points && order(l, me) < 0).length + cast.filter(l => order(l, me) < 0).length;
    // The head may be a minute old: never a place in it for somebody it does not show.
    const place = Math.max(head + 1, 1 + before), from = Math.max(0, at - around);
    return { top, near: lines.slice(from, at + around + 1).map((l, i) => row(l, place - at + from + i, key)), me: place };
  }

  return {
    of: key => whole(key).catch(() => ({ top: rows([...book.cast.members], key), near: [], me: null })),
  };
}
