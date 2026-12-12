import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';

export type OperationsSceneStatus = 'ok' | 'scheduled' | 'attention';

export interface OperationsSceneItem {
  icon: string;
  name: string;
  meta: string;
  status: OperationsSceneStatus;
}

export interface OperationsScene {
  /** Heading of the board, e.g. "Network and connectivity". */
  title: string;
  items: readonly OperationsSceneItem[];
  /** Upcoming change in the footer, e.g. the next maintenance window. */
  nextLabel: string;
  nextValue: string;
}

const STATUS_LABELS: Record<OperationsSceneStatus, string> = {
  ok: 'Healthy',
  scheduled: 'Scheduled',
  attention: 'Attention',
};

/** Managed IT scene: the operations board ForePath runs for one IT domain, from health to the next change. */
@Component({
  selector: 'framework-forepath-operations-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent],
  templateUrl: './operations-illustration.component.html',
  styleUrl: './operations-illustration.component.scss',
})
export class OperationsIllustrationComponent {
  readonly label = input.required<string>();
  readonly scene = input.required<OperationsScene>();
  /** Icons of all IT domains for the rail; `activeIcon` marks the one shown. */
  readonly railIcons = input.required<readonly string[]>();
  readonly activeIcon = input.required<string>();

  protected readonly statusLabels = STATUS_LABELS;
  protected readonly attentionCount = computed(
    () => this.scene().items.filter((item) => item.status === 'attention').length,
  );
  // One short dip in an otherwise steady month.
  protected readonly uptimeBars = Array.from({ length: 30 }, (_, day) => day === 17);
}
