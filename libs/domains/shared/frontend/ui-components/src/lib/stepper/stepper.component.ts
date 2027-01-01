import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';

import { FpcSpinnerComponent } from '../spinner/spinner.component';
import { FpcStepsComponent } from '../steps/steps.component';
import { fpcNextStep, type FpcStep, fpcStepReachable } from '../steps/steps.utils';

/**
 * Wizard steps (horizontal header, vertical on narrow hosts) with Back / Next / Finish. The
 * consumer renders the active step's content (`@switch (stepper.active())`). Linear by default:
 * the user moves forward only past steps that are not `invalid`.
 *
 * Slots: default = the active step's body, `[fpcStepperActions]` = extra footer buttons (left of
 * Back / Next, e.g. "Edit as YAML").
 */
@Component({
  selector: 'fpc-stepper',
  standalone: true,
  imports: [FpcSpinnerComponent, FpcStepsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  exportAs: 'fpcStepper',
  host: { class: 'fpc-stepper' },
  templateUrl: './stepper.component.html',
  styleUrl: './stepper.component.scss',
})
export class FpcStepperComponent {
  readonly steps = input<readonly FpcStep[]>([]);
  readonly active = model(0);
  readonly linear = input(true, { transform: booleanAttribute });
  readonly showNavigation = input(true, { transform: booleanAttribute });
  /** Something is running: no button works, and the one on the right shows it. */
  readonly busy = input(false, { transform: booleanAttribute });
  /** See `fpc-steps`. */
  readonly prominent = input(false, { transform: booleanAttribute });
  readonly ariaLabel = input('Steps');
  readonly backLabel = input('Back');
  readonly nextLabel = input('Next');
  readonly finishLabel = input('Finish');
  readonly optionalLabel = input('optional');
  /** With it, the first step has a button that leaves the wizard (`exited`). */
  readonly exitLabel = input<string | null>(null);

  readonly finished = output<void>();
  readonly exited = output<void>();

  protected readonly current = computed(() => this.steps()[this.active()] ?? null);
  private readonly nextIndex = computed(() => fpcNextStep(this.steps(), this.active(), 1));
  private readonly previousIndex = computed(() => fpcNextStep(this.steps(), this.active(), -1));

  readonly isFirst = computed(() => this.previousIndex() === null);
  readonly isLast = computed(() => this.nextIndex() === null);
  readonly canNext = computed(() => {
    const index = this.nextIndex();

    return !this.busy() && index !== null && this.reachable(index);
  });
  readonly canFinish = computed(() => !this.busy() && this.steps().every((step) => step.disabled || !step.invalid));

  reachable(index: number): boolean {
    return fpcStepReachable(this.steps(), this.active(), index, this.linear());
  }

  goTo(index: number): boolean {
    if (this.busy() || !this.reachable(index)) return false;

    this.active.set(index);

    return true;
  }

  next(): boolean {
    const index = this.nextIndex();

    return index !== null && this.goTo(index);
  }

  previous(): boolean {
    const index = this.previousIndex();

    return index !== null && this.goTo(index);
  }
}
