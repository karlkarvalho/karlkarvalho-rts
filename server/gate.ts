// Who may open a line to the server: only the game's own pages, and only so many from one address.

/** Whether a page belongs to the site it is calling. A browser always says where a page came from, and the page cannot change it. */
export function sameSite(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || !host) return false;
  try { const from = new URL(origin); return /^https?:$/.test(from.protocol) && from.host === host.toLowerCase(); } catch { return false; }
}

/**
 * The address a connection comes from; behind the proxy, the last one in X-Forwarded-For, as whoever calls can write the ones before it.
 * Documented by Google: behind an external load balancer the header is `[supplied,]client,load balancer`. Assumed, as nothing is said of it:
 * straight to Cloud Run (*.run.app or a domain mapping), as here, the client comes last. Were that wrong, everyone would share one limit:
 * check it after a deploy, from two networks. With a load balancer in front, the client would be the one before the last.
 */
export function addressOf(forwarded: string | undefined, socket: string | undefined, behindProxy: boolean): string {
  return (behindProxy && forwarded?.split(',').at(-1)?.trim()) || socket || '';
}

export interface Gate { enter(address: string): boolean; leave(address: string): void }
/** Counts the connections open from each address, and lets in no more than `most`; 0 is no limit. */
export function createGate(most: number): Gate {
  const open = new Map<string, number>();
  return {
    enter(address) { const n = open.get(address) ?? 0; if (most > 0 && n >= most) return false; open.set(address, n + 1); return true; },
    leave(address) { const n = open.get(address) ?? 0; if (n > 1) open.set(address, n - 1); else open.delete(address); },
  };
}
