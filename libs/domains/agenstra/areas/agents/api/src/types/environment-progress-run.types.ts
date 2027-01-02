import type {
  EnvironmentProgressDto,
  EnvironmentProgressOperation,
  EnvironmentProgressStep,
} from './environment-progress.types';

/** One step of an operation. The weights are relative and decide about the percentage. */
export interface EnvironmentProgressStepPlan {
  step: EnvironmentProgressStep;
  weight: number;
}

export interface StartEnvironmentProgressOptions {
  agentId?: string | null;
  agentName: string;
  operation: EnvironmentProgressOperation;
  steps: readonly EnvironmentProgressStepPlan[];
}

export type EnvironmentProgressBroadcaster = (progress: EnvironmentProgressDto) => void;

/** Reports the progress of one operation. Nothing happens any more after it was completed or has failed. */
export interface EnvironmentProgressRun {
  setAgentId(agentId: string): void;
  /** Goes on to a step of the plan, if wanted with a part of it that is already done (0 to 1). */
  advance(step: EnvironmentProgressStep, fraction?: number): void;
  /** Part of the current step that is done (0 to 1), for example how much of an image was loaded. */
  reportStepProgress(fraction: number): void;
  complete(): void;
  fail(error: unknown): void;
}
