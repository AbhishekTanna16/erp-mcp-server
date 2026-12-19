/** Keys that carry nothing Claude needs and only cost tokens. Adjust for your ERP's payloads. */
const NOISE = new Set(['links', '_links', 'html', 'raw', 'deleted_at']);

/** Drops nulls, empty strings/arrays/objects and noise keys, recursively. Ids, numbers, dates, names and amounts stay. */
export function compact(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(compact).filter(v => v !== undefined);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (NOISE.has(k)) continue;
      const c = compact(v);
      if (c !== undefined) out[k] = c;
    }
    return Object.keys(out).length === 0 ? undefined : out;
  }
  if (value === null || value === '') return undefined;
  return value;
}
