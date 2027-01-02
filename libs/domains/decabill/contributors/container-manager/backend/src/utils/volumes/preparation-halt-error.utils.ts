import type { StackPreparation } from '../../types/swarm-stacks.types';

/** Stops a preparation from anywhere below. Null: the stack was saved again, so this file is no longer the right one. */
export class PreparationHaltError extends Error {
  constructor(readonly result: Exclude<StackPreparation, { input: string }> | null) {
    super('Stack is not deployed');
  }
}
