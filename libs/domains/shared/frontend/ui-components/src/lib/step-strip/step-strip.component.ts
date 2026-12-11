import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  type EnvironmentProviders,
  inject,
  InjectionToken,
  makeEnvironmentProviders,
} from '@angular/core';

import { FpcStepStripDirective } from './step-strip.directive';

/** Texts of `fpc-step-strip`; provide them once per app (localized) with `provideFpcStepStripLabels()`. */
export interface FpcStepStripLabels {
  previous: string;
  next: string;
}

const DEFAULT_STEP_STRIP_LABELS: FpcStepStripLabels = { previous: 'Earlier steps', next: 'Later steps' };

export const FPC_STEP_STRIP_LABELS = new InjectionToken<FpcStepStripLabels>('FPC_STEP_STRIP_LABELS', {
  providedIn: 'root',
  factory: () => DEFAULT_STEP_STRIP_LABELS,
});

export function provideFpcStepStripLabels(labels: Partial<FpcStepStripLabels>): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: FPC_STEP_STRIP_LABELS, useValue: { ...DEFAULT_STEP_STRIP_LABELS, ...labels } },
  ]);
}

/**
 * Chevrons around a step list (`<ol fpcStepStrip>` projected inside): shown only while the steps overflow, each one
 * disabled (still visible) at its end. The strip itself keeps the current step in view; the chevrons page through
 * the rest.
 *
 * `<fpc-step-strip><ol class="…" fpcStepStrip>…</ol></fpc-step-strip>`
 */
@Component({
  selector: 'fpc-step-strip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-step-strip-nav' },
  templateUrl: './step-strip.component.html',
  styleUrl: './step-strip.component.scss',
})
export class FpcStepStripComponent {
  readonly strip = contentChild(FpcStepStripDirective);
  readonly labels = inject(FPC_STEP_STRIP_LABELS);
}
