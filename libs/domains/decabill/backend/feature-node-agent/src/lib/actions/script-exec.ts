import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES,
  type NodeAgentExecPayload,
} from '@forepath/decabill/shared/util-node-agent-protocol';

export interface ScriptExecResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  truncated: boolean;
  durationMs: number;
  error?: string;
}

export interface ScriptExecOptions {
  /** Private directory for `file` mode scripts (created 0700). */
  runtimeDir: string;
  timeoutMs: number;
  /** Test hook. */
  shell?: string;
}

/** Time to collect remaining output after the script exited. */
const EXIT_GRACE_MS = 2_000;
const SAFE_PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin';

/** Interpreter and its arguments from a shebang line; bash for scripts without one. */
export function resolveInterpreter(script: string, fallback = '/bin/bash'): string[] {
  const firstLine = script.split('\n', 1)[0] ?? '';

  if (!firstLine.startsWith('#!')) {
    return [fallback];
  }

  const parts = firstLine.slice(2).trim().split(/\s+/).filter(Boolean);

  return parts.length > 0 ? parts : [fallback];
}

class CappedBuffer {
  private readonly chunks: Buffer[] = [];
  private size = 0;
  truncated = false;

  constructor(private readonly max: number) {}

  push(chunk: Buffer): void {
    if (this.size >= this.max) {
      this.truncated = true;

      return;
    }

    const room = this.max - this.size;

    if (chunk.length > room) {
      this.chunks.push(chunk.subarray(0, room));
      this.size = this.max;
      this.truncated = true;

      return;
    }

    this.chunks.push(chunk);
    this.size += chunk.length;
  }

  toString(): string {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}

/**
 * Runs one action script as the agent user (root, like the SSH executor and cloud-init did before):
 * `command` mode through `bash -c`, `file` mode from a private runtime file through the interpreter of its shebang
 * (the runtime dir may be mounted noexec). The process group is killed on timeout; output is capped per stream.
 */
export async function runScript(
  id: string,
  payload: NodeAgentExecPayload,
  options: ScriptExecOptions,
): Promise<ScriptExecResult> {
  const startedAt = Date.now();
  const maxOutput = payload.maxOutputBytes ?? NODE_AGENT_DEFAULT_MAX_OUTPUT_BYTES;
  const shell = options.shell ?? '/bin/bash';
  let file: string | undefined;
  let argv: string[];

  if (payload.mode === 'file') {
    await mkdir(options.runtimeDir, { recursive: true, mode: 0o700 });
    file = join(options.runtimeDir, `action-${id}`);
    await writeFile(file, payload.script, { mode: 0o700 });
    argv = [...resolveInterpreter(payload.script, shell), file];
  } else {
    argv = [shell, '-c', payload.script];
  }

  try {
    return await new Promise<ScriptExecResult>((resolve) => {
      const stdout = new CappedBuffer(maxOutput);
      const stderr = new CappedBuffer(maxOutput);
      let timedOut = false;
      let settled = false;
      const child = spawn(argv[0] as string, argv.slice(1), {
        cwd: '/',
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          PATH: SAFE_PATH,
          HOME: process.env['HOME'] || '/root',
          LANG: 'C.UTF-8',
          DEBIAN_FRONTEND: 'noninteractive',
        },
      });
      const timer = setTimeout(() => {
        timedOut = true;

        try {
          if (child.pid) process.kill(-child.pid, 'SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }, options.timeoutMs);
      const finish = (result: Omit<ScriptExecResult, 'durationMs' | 'stdout' | 'stderr' | 'truncated'>) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        child.stdout?.destroy();
        child.stderr?.destroy();
        resolve({
          ...result,
          stdout: stdout.toString(),
          stderr: stderr.toString(),
          truncated: stdout.truncated || stderr.truncated,
          durationMs: Date.now() - startedAt,
        });
      };

      child.stdout?.on('data', (chunk: Buffer) => stdout.push(chunk));
      child.stderr?.on('data', (chunk: Buffer) => stderr.push(chunk));
      child.on('error', (error) => finish({ exitCode: null, error: error.message }));
      const outcome = (code: number | null) =>
        timedOut ? { exitCode: null, error: `Timed out after ${options.timeoutMs}ms` } : { exitCode: code };

      child.on('close', (code) => finish(outcome(code)));
      // A daemon started by the script may keep the output pipes open: finish shortly after the script itself exited
      // instead of waiting for the pipes (and leave such background processes running, like an SSH session would).
      child.on('exit', (code) => {
        setTimeout(() => finish(outcome(code)), EXIT_GRACE_MS).unref?.();
      });
    });
  } finally {
    if (file) {
      await rm(file, { force: true });
    }
  }
}
