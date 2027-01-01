/** One step of `fpc-steps` and `fpc-stepper`. */
export interface FpcStep {
  id: string;
  label: string;
  description?: string;
  /** The step's input is incomplete / invalid: a linear stepper does not move past it. */
  invalid?: boolean;
  optional?: boolean;
  disabled?: boolean;
}

/** Whether a stepper at `active` may jump to `target` (back always; forward only over valid, enabled steps when linear). */
export function fpcStepReachable(steps: readonly FpcStep[], active: number, target: number, linear: boolean): boolean {
  if (target < 0 || target >= steps.length || steps[target].disabled) return false;

  if (target <= active || !linear) return true;

  return steps.slice(0, target).every((step) => step.disabled || !step.invalid);
}

/** The next step in a direction that is not disabled, or `null` at the end. */
export function fpcNextStep(steps: readonly FpcStep[], active: number, direction: 1 | -1): number | null {
  for (let index = active + direction; index >= 0 && index < steps.length; index += direction) {
    if (!steps[index].disabled) return index;
  }

  return null;
}
