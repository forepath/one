import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { ServiceDetailPageComponent } from '../service-detail-page.component';

/**
 * The router keeps one component while only the ids in the URL change (sidebar, search). A service page holds state of
 * its service everywhere (add-on tabs, open dialogs, a revealed key), so every service gets a new page.
 */
@Component({
  selector: 'framework-service-detail-route',
  standalone: true,
  imports: [ServiceDetailPageComponent],
  styleUrl: './service-detail-route.component.scss',
  templateUrl: './service-detail-route.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceDetailRouteComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });

  protected readonly service = computed(() => [
    `${this.params().get('subscriptionId')}/${this.params().get('itemId')}`,
  ]);
}
