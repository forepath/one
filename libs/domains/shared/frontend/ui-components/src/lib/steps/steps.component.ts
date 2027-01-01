import { NgTemplateOutlet } from '@angular/common';
import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

import { FpcStepStripComponent } from '../step-strip/step-strip.component';
import { FpcStepStripDirective } from '../step-strip/step-strip.directive';

import { type FpcStep, fpcStepReachable } from './steps.utils';

/**
 * The row of steps of a wizard. `fpc-stepper` has it together with content and buttons. Alone it is for wizards whose
 * buttons are somewhere else, such as in the footer of a dialog.
 */
@Component({
  selector: 'fpc-steps',
  standalone: true,
  imports: [FpcStepStripComponent, FpcStepStripDirective, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-steps d-block', '[class.fpc-steps--prominent]': 'prominent()' },
  templateUrl: './steps.component.html',
  styleUrl: './steps.component.scss',
})
export class FpcStepsComponent {
  readonly steps = input.required<readonly FpcStep[]>();
  /** Index of the current step. */
  readonly active = input.required<number>();
  /** Everything is done, no step is the current one any more. */
  readonly completed = input(false, { transform: booleanAttribute });
  /** Steps are buttons that lead to them. */
  readonly selectable = input(false, { transform: booleanAttribute });
  readonly linear = input(true, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Larger numbers, filled when done. For wizards that are the main content, such as an order. */
  readonly prominent = input(false, { transform: booleanAttribute });
  readonly ariaLabel = input.required<string>();
  readonly optionalLabel = input<string | null>(null);

  /** Index of the step a person has chosen. */
  readonly chosen = output<number>();

  protected readonly items = computed(() =>
    this.steps().map((step, index) => {
      const isBefore = this.completed() || index < this.active();

      return {
        ...step,
        isActive: !this.completed() && index === this.active(),
        isDone: isBefore && !step.invalid,
        isFaulty: isBefore && !!step.invalid,
        isReachable: !this.disabled() && fpcStepReachable(this.steps(), this.active(), index, this.linear()),
      };
    }),
  );
}
