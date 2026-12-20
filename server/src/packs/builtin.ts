// Built-in packs: content/packs/<id>.json, read-only, shipped with the code.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkPack, type Pack } from '@party/shared';

/** A built-in pack's id is its file name: lowercase latin letters, digits and "-". */
const BUILTIN_ID = /^[a-z0-9-]+$/;

/**
 * Reads every content/packs/*.json, in file name order, and checks it with the same schema
 * as players' packs. Throws with the file name and the problems, so a typo in a file stops
 * the server at startup instead of breaking a game later.
 */
export function loadBuiltinPacks(dir: string): Pack[] {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort();
  if (files.length === 0) throw new Error(`No built-in packs in ${dir}`);

  return files.map((file) => {
    const id = file.slice(0, -'.json'.length);
    const fail = (problem: string): never => {
      throw new Error(`Built-in pack ${join(dir, file)}: ${problem}`);
    };
    if (!BUILTIN_ID.test(id)) fail('the file name must be lowercase latin letters, digits or "-"');

    let data: unknown;
    try {
      data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    } catch (error) {
      return fail(`not valid JSON (${(error as Error).message})`);
    }
    const result = checkPack(data);
    if (!result.ok) return fail(result.issues.map((i) => `${i.path || 'pack'}: ${i.message}`).join('; '));
    return { ...result.pack, id, builtIn: true, createdAt: null, updatedAt: null };
  });
}
