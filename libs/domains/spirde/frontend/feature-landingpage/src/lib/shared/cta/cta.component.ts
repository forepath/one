import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SharedContactPersonComponent } from '@forepath/shared/frontend/feature-landingpage';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

/** Closing call to action: builder and contact. */
@Component({
  selector: 'framework-spirde-cta',
  standalone: true,
  imports: [FpcButtonComponent, RouterModule, SharedContactPersonComponent],
  templateUrl: './cta.component.html',
  styleUrl: './cta.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeCtaComponent {
  readonly heading = input.required<string>();
  readonly lead = input.required<string>();
  /** The people behind the answers (home page and "How it works"). */
  readonly showPeople = input(false);
}
