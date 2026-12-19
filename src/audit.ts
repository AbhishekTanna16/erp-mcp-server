import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export interface AuditEntry {
  time: string;          // UTC ISO 8601
  tool: string;
  params: Record<string, unknown>;
  erp_status: number | null;
  erp_calls: number;
  duration_ms: number;
  rows: number | null;
  outcome: 'ok' | 'error';
  error?: string;
}

/**
 * JSON-lines audit log: one line per tool call. It never receives the API key, the access token
 * or response bodies. "stdout" hands lines to your platform's log service; "memory" is for tests.
 */
export class AuditLog {
  readonly entries: AuditEntry[] = [];

  constructor(private readonly target: string, private readonly redact: (s: string) => string) {}

  write(entry: AuditEntry): void {
    const line = this.redact(JSON.stringify(entry));
    this.entries.push(JSON.parse(line) as AuditEntry);
    if (this.entries.length > 1000) this.entries.shift();
    if (this.target === 'stdout') {
      process.stdout.write(line + '\n');
    } else if (this.target !== 'memory') {
      mkdirSync(dirname(this.target), { recursive: true });
      appendFileSync(this.target, line + '\n');
    }
  }
}
