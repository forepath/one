import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedHeroMascotComponent, SharedMarkStackComponent } from '@forepath/shared/frontend/feature-landingpage';

/** Hero of the subpages: mark stack, title (first part emphasized), lead and projected buttons. */
@Component({
  selector: 'framework-spirde-page-hero',
  standalone: true,
  imports: [SharedHeroMascotComponent, SharedMarkStackComponent],
  templateUrl: './page-hero.component.html',
  styleUrl: './page-hero.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdePageHeroComponent {
  readonly heading = input.required<string>();
  readonly lead = input.required<string>();
}
