import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Two halves of one drawing: the data center in cross-section, and one of its servers enlarged. Side by side the zoom
 * lines of the halves meet at the shared edge (same height, no gap between them).
 */
@Component({
  selector: 'framework-spirde-building-illustration',
  standalone: true,
  templateUrl: './building-illustration.component.html',
  styleUrl: './building-illustration.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
})
export class SpirdeBuildingIllustrationComponent {
  readonly part = input.required<'building' | 'server'>();

  /** Left edges of the racks, the servers in each (the second one of the last rack is the enlarged one). */
  readonly racks = [228, 308, 388, 468];
  readonly units = [0, 1, 2, 3, 4];
  /** Left edges of the panels in the enlarged server. */
  readonly panels = [68, 228, 388];
  readonly rules = [0, 1, 2];
}
