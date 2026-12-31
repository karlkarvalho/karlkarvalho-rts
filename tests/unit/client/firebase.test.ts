import { describe, expect, it } from 'vitest';
import { problemOf } from '../../../src/client/firebase';

describe('what went wrong when signing in', () => {
  it.each([['auth/invalid-credential', 'wrong'], ['auth/wrong-password', 'wrong'], ['auth/user-not-found', 'wrong'], ['auth/user-mismatch', 'wrong'], ['auth/email-already-in-use', 'taken'], ['auth/weak-password', 'weak'],
    ['auth/password-does-not-meet-requirements', 'weak'], ['auth/invalid-email', 'email'], ['auth/network-request-failed', 'offline'], ['auth/too-many-requests', 'often'], ['auth/popup-closed-by-user', 'closed'], ['auth/cancelled-popup-request', 'closed'],
    ['auth/popup-blocked', 'blocked'], ['auth/operation-not-supported-in-this-environment', 'blocked'], ['auth/whatever', 'other']])('reads %s as %s', (code, problem) => { expect(problemOf({ code })).toBe(problem); });
  it('reads anything else as other', () => { for (const e of [null, undefined, 'x', new Error('x'), { code: 7 }]) expect(problemOf(e)).toBe('other'); });
});
