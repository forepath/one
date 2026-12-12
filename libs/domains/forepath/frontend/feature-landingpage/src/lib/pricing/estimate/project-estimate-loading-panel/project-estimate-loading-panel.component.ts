import { ChangeDetectionStrategy, Component, DestroyRef, NgZone, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ProjectEstimatorFacade } from '@forepath/forepath/frontend/data-access-project-estimator';
import { FpcAlertComponent, FpcSpinnerComponent } from '@forepath/shared/frontend/ui-components';
import { auditTime, distinctUntilChanged } from 'rxjs';

import {
  OVERLAY_MESSAGE_ROTATION_MS,
  PROJECT_ESTIMATE_GENERATING_MESSAGES,
  PROJECT_ESTIMATE_WARMUP_MESSAGES,
} from '../project-estimate-overlay.messages';

export type EstimateLoadingMode = 'checking' | 'warmup' | 'generating';

@Component({
  selector: 'framework-forepath-project-estimate-loading-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcAlertComponent, FpcSpinnerComponent],
  styleUrl: './project-estimate-loading-panel.component.scss',
  templateUrl: './project-estimate-loading-panel.component.html',
})
export class ForepathProjectEstimateLoadingPanelComponent {
  readonly mode = input.required<EstimateLoadingMode>();

  readonly rotatingMessage = signal('');
  readonly progressPercent = signal(0);

  readonly warmupOverlayAriaLabel = $localize`:@@featureForepathProjectEstimate-warmupOverlayAriaLabel:Preparing to quote`;
  readonly generatingOverlayAriaLabel = $localize`:@@featureForepathProjectEstimate-generatingOverlayAriaLabel:Generating your instant quote`;

  private readonly destroyRef = inject(DestroyRef);
  private readonly ngZone = inject(NgZone);
  private readonly facade = inject(ProjectEstimatorFacade);

  private messageIndex = 0;
  private rotationTimer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    effect(() => {
      const mode = this.mode();

      if (mode === 'checking') {
        this.stopMessageRotation();
        this.rotatingMessage.set('');

        return;
      }

      const messages = this.getMessages(mode);

      this.messageIndex = 0;
      this.rotatingMessage.set(messages[0] ?? '');
      this.restartMessageRotation(mode);
    });

    this.facade.modelLoadProgress$
      .pipe(
        auditTime(500),
        distinctUntilChanged((previous, current) => Math.round(previous * 10) === Math.round(current * 10)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((progress) => {
        if (this.mode() !== 'warmup') {
          return;
        }

        this.progressPercent.set(Math.min(100, Math.max(0, Math.round(progress * 100))));
      });

    this.destroyRef.onDestroy(() => this.stopMessageRotation());
  }

  private restartMessageRotation(mode: EstimateLoadingMode): void {
    this.stopMessageRotation();

    const messages = this.getMessages(mode);

    if (messages.length <= 1) {
      return;
    }

    this.rotationTimer = this.ngZone.runOutsideAngular(() =>
      setInterval(() => {
        this.messageIndex = (this.messageIndex + 1) % messages.length;
        this.ngZone.run(() => {
          this.rotatingMessage.set(messages[this.messageIndex] ?? '');
        });
      }, OVERLAY_MESSAGE_ROTATION_MS),
    );
  }

  private stopMessageRotation(): void {
    if (this.rotationTimer !== null) {
      clearInterval(this.rotationTimer);
      this.rotationTimer = null;
    }
  }

  private getMessages(mode: EstimateLoadingMode): readonly string[] {
    return mode === 'warmup' ? PROJECT_ESTIMATE_WARMUP_MESSAGES : PROJECT_ESTIMATE_GENERATING_MESSAGES;
  }
}
