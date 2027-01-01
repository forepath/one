import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type FpcStepGaugeTone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

/** Drawing area: the width of the half circle; the height follows. */
const WIDTH = 120;
const STROKE = 10;
const GAP_DEGREES = 4;

/**
 * Half circle with one segment per step, filled up to the current one. For ratings in a few named steps: it shows the
 * step's name and never a number.
 */
@Component({
  selector: 'fpc-step-gauge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fpc-step-gauge',
    '[class.fpc-step-gauge--loading]': 'loading()',
    '[attr.data-tone]': 'tone()',
    '[style.width.px]': 'size()',
    role: 'img',
    '[attr.aria-busy]': 'loading() || null',
    '[attr.aria-label]': 'accessibleName()',
  },
  templateUrl: './step-gauge.component.html',
  styleUrl: './step-gauge.component.scss',
})
export class FpcStepGaugeComponent {
  /** Number of steps (segments). */
  readonly steps = input(4);
  /** Current step, 1 = lowest; 0 fills nothing. */
  readonly step = input(0);
  /** Translated name of the current step, shown below the arc. */
  readonly stepLabel = input('');
  /** What is rated (accessible name together with the step, e.g. "Your account: Good"). */
  readonly label = input.required<string>();
  readonly tone = input<FpcStepGaugeTone>('neutral');
  /** Keeps its size, without a step. */
  readonly loading = input(false);
  /** Width in pixels. */
  readonly size = input(176);

  protected readonly viewBox = `0 0 ${WIDTH} ${WIDTH / 2}`;
  protected readonly strokeWidth = STROKE;
  protected readonly accessibleName = computed(() =>
    this.loading() || !this.stepLabel() ? this.label() : `${this.label()}: ${this.stepLabel()}`,
  );
  protected readonly segments = computed(() => {
    const count = Math.max(Math.floor(this.steps()), 1);
    const sweep = (180 - GAP_DEGREES * (count - 1)) / count;

    return Array.from({ length: count }, (_, index) => {
      const start = 180 - index * (sweep + GAP_DEGREES);

      return { path: arc(start, start - sweep), filled: !this.loading() && index < this.step() };
    });
  });
}

/** Arc between two angles (180 = left end, 0 = right end) of the half circle. */
function arc(from: number, to: number): string {
  const radius = (WIDTH - STROKE) / 2;
  const point = (degrees: number) => {
    const radians = (degrees * Math.PI) / 180;

    return `${(WIDTH / 2 + radius * Math.cos(radians)).toFixed(2)} ${(WIDTH / 2 - radius * Math.sin(radians)).toFixed(2)}`;
  };

  return `M ${point(from)} A ${radius} ${radius} 0 0 1 ${point(to)}`;
}
