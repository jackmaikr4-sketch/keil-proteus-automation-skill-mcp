import { spawn, ChildProcessWithoutNullStreams } from 'node:child_process';
import { randomUUID } from 'node:crypto';
export const HELPER_TIMEOUT = 'Desktop operation timed out; helper restarted; UI state unknown';
type Pending = {
  id: string;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
};
// One request in flight. Failures invalidate the process, never replay the request.
export class PersistentHelper {
  private child?: ChildProcessWithoutNullStreams;
  private pending?: Pending;
  private tail: Promise<unknown> = Promise.resolve();
  private buffer = '';
  private stderr = '';
  private closed = false;
  constructor(
    private command: string,
    private args: string[],
  ) {}
  get pid() {
    return this.child?.pid;
  }
  request(input: Record<string, unknown>, timeout: number): Promise<any> {
    const result = this.tail.then(() => this.dispatch(input, timeout));
    this.tail = result.catch(() => {});
    return result;
  }
  private reference(active: boolean) {
    const c = this.child;
    if (!c) return;
    active ? c.ref() : c.unref();
    for (const stream of [c.stdin, c.stdout, c.stderr]) {
      const s = stream as any;
      active ? s.ref?.() : s.unref?.();
    }
  }
  private stop(error?: Error) {
    const c = this.child;
    this.child = undefined;
    this.buffer = '';
    if (c) {
      c.kill();
      c.stdin.destroy();
      c.stdout.destroy();
      c.stderr.destroy();
    }
    const p = this.pending;
    this.pending = undefined;
    if (p) {
      clearTimeout(p.timer);
      p.reject(error ?? new Error('Desktop helper closed; UI state unknown'));
    }
  }
  close() {
    this.closed = true;
    this.stop();
  }
  private start() {
    const c = spawn(this.command, this.args, { windowsHide: true, shell: false, stdio: 'pipe' });
    this.child = c;
    this.stderr = '';
    this.buffer = '';
    c.stdout.setEncoding('utf8');
    c.stderr.setEncoding('utf8');
    c.stderr.on('data', (chunk) => {
      if (this.child === c) this.stderr = (this.stderr + chunk).slice(-4096);
    });
    c.on('error', (e) => {
      if (this.child === c)
        this.stop(new Error('Desktop helper failed: ' + e.message + '; UI state unknown'));
    });
    c.on('exit', (code) => {
      if (this.child === c)
        this.stop(new Error(`Desktop helper exited (${code}); UI state unknown: ${this.stderr}`));
    });
    c.stdin.on('error', (e) => {
      if (this.child === c)
        this.stop(new Error('Desktop helper input failed: ' + e.message + '; UI state unknown'));
    });
    c.stdout.on('data', (chunk) => {
      if (this.child !== c) return;
      this.buffer += chunk;
      if (this.buffer.length > 16 * 1024 * 1024) {
        this.stop(new Error('Desktop helper protocol response too large; UI state unknown'));
        return;
      }
      let end;
      while ((end = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer
          .slice(0, end)
          .replace(/^\uFEFF/, '')
          .trim();
        this.buffer = this.buffer.slice(end + 1);
        let message: any;
        try {
          message = JSON.parse(line);
        } catch {
          this.stop(new Error('Desktop helper protocol invalid JSON; UI state unknown'));
          return;
        }
        const p = this.pending;
        if (!p || message?.requestId !== p.id || !Object.hasOwn(message, 'result')) {
          this.stop(
            new Error('Desktop helper protocol requestId/envelope mismatch; UI state unknown'),
          );
          return;
        }
        clearTimeout(p.timer);
        this.pending = undefined;
        this.reference(false);
        p.resolve(message.result);
      }
    });
  }
  private dispatch(input: Record<string, unknown>, timeout: number): Promise<any> {
    if (this.closed) return Promise.reject(new Error('Desktop helper closed'));
    if (!this.child) this.start();
    this.reference(true);
    return new Promise((resolve, reject) => {
      const requestId = randomUUID();
      const timer = setTimeout(() => this.stop(new Error(HELPER_TIMEOUT)), timeout);
      this.pending = { id: requestId, resolve, reject, timer };
      try {
        this.child!.stdin.write(JSON.stringify({ ...input, requestId }) + '\n');
      } catch (e) {
        this.stop(e as Error);
      }
    });
  }
}
