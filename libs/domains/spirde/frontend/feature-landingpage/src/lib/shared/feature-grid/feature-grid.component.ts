import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterModule } from '@angular/router';

export interface SpirdeFeature {
  icon: string;
  title: string;
  text: string;
  link?: { label: string; routerLink: string; queryParams?: Record<string, string>; fragment?: string };
}

/** Section with a heading, a lead and a panel of short feature texts. */
@Component({
  selector: 'framework-spirde-feature-grid',
  standalone: true,
  imports: [RouterModule],
  templateUrl: './feature-grid.component.html',
  styleUrl: './feature-grid.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeFeatureGridComponent {
  readonly sectionId = input.required<string>();
  readonly heading = input.required<string>();
  readonly lead = input<string | null>(null);
  readonly features = input.required<readonly SpirdeFeature[]>();
  readonly tinted = input(false);
  readonly columns = input<2 | 3 | 4>(3);
}
