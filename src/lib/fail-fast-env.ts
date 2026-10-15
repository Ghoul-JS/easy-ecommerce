import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AstroIntegration } from 'astro';
import { parseEnv } from '../env.schema';

function loadDotEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    const text = readFileSync(join(process.cwd(), '.env'), 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq === -1) continue;
      let value = trimmed.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      out[trimmed.slice(0, eq).trim()] = value;
    }
  } catch {
    // .env missing entirely -> validation below reports it by name
  }
  return out;
}

/**
 * Fails `astro dev` at startup when required env vars are missing.
 * Astro's own env.schema validation only runs when `astro:env/server` is
 * imported (lazily, on first request) — this hook closes that gap.
 */
export function failFastEnv(): AstroIntegration {
  return {
    name: 'fail-fast-env',
    hooks: {
      'astro:server:setup': () => {
        parseEnv({ ...loadDotEnv(), ...process.env });
      },
    },
  };
}
