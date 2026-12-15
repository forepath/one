import type { NodeAgentExecPayload, ServerActionMessage } from '@forepath/decabill/shared/util-node-agent-protocol';

import { INTERRUPTED_ERROR, type ActionJournal } from './action-journal';
import { runScript, type ScriptExecResult } from './script-exec';

const MAX_PARALLEL = 4;
const REMEMBERED_RESULTS = 200;

export type ActionExecutor = (
  id: string,
  payload: NodeAgentExecPayload,
  timeoutMs: number,
) => Promise<ScriptExecResult>;

/**
 * Runs exec actions with bounded parallelism. An action id runs at most once: a redelivered action (after a reconnect)
 * joins the running execution or gets the remembered result again. With a journal this also holds across restarts:
 * finished results are re-sent and actions interrupted mid-run are reported, not started again.
 */
export class ActionRunner {
  private readonly running = new Map<string, Promise<ScriptExecResult>>();
  private readonly results = new Map<string, ScriptExecResult>();
  private readonly queue: Array<() => void> = [];
  private active = 0;

  constructor(
    private readonly runtimeDir: string,
    private readonly executor: ActionExecutor = (id, payload, timeoutMs) =>
      runScript(id, payload, { runtimeDir, timeoutMs }),
    private readonly journal: ActionJournal | null = null,
  ) {}

  get activeCount(): number {
    return this.active;
  }

  isKnown(id: string): boolean {
    return this.running.has(id) || this.results.has(id);
  }

  run(action: ServerActionMessage & { payload: NodeAgentExecPayload }): Promise<ScriptExecResult> {
    const remembered = this.results.get(action.id);

    if (remembered) return Promise.resolve(remembered);

    const existing = this.running.get(action.id);

    if (existing) return existing;

    const execution = this.schedule(() => this.execute(action)).then(
      (result) => {
        this.remember(action.id, result);

        return result;
      },
      (error: unknown) => {
        const result: ScriptExecResult = {
          exitCode: null,
          stdout: '',
          stderr: '',
          truncated: false,
          durationMs: 0,
          error: error instanceof Error ? error.message : String(error),
        };

        this.remember(action.id, result);

        return result;
      },
    );

    this.running.set(action.id, execution);
    void execution.finally(() => this.running.delete(action.id));

    return execution;
  }

  private async execute(action: ServerActionMessage & { payload: NodeAgentExecPayload }): Promise<ScriptExecResult> {
    if (!this.journal) return await this.executor(action.id, action.payload, action.timeoutMs);

    const entry = await this.journal.lookup(action.id);

    if (entry?.state === 'finished') return entry.result;

    if (entry?.state === 'interrupted') {
      const result = {
        exitCode: null,
        stdout: '',
        stderr: '',
        truncated: false,
        durationMs: 0,
        error: INTERRUPTED_ERROR,
      };

      await this.journal.saveResult(action.id, result);

      return result;
    }

    await this.journal.markStarted(action.id);
    const result = await this.executor(action.id, action.payload, action.timeoutMs);

    await this.journal.saveResult(action.id, result);

    return result;
  }

  private remember(id: string, result: ScriptExecResult): void {
    this.results.set(id, result);

    while (this.results.size > REMEMBERED_RESULTS) {
      const oldest = this.results.keys().next().value;

      if (oldest === undefined) break;
      this.results.delete(oldest);
    }
  }

  private schedule<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const start = () => {
        this.active += 1;
        task()
          .then(resolve, reject)
          .finally(() => {
            this.active -= 1;
            this.queue.shift()?.();
          });
      };

      if (this.active < MAX_PARALLEL) start();
      else this.queue.push(start);
    });
  }
}
