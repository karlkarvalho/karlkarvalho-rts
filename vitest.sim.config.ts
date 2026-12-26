// npm run sim: hundreds of whole matches between bots, to check the balance.
import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['tests/simulation/**/*.sim.ts'], testTimeout: 1_800_000 } });
