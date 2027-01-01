import { booleanAttribute, ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  resolveServiceDisplayLabel,
  resolveServiceSecondaryLabel,
} from '@forepath/decabill/frontend/data-access-billing-console';

export type NamedService = Parameters<typeof resolveServiceDisplayLabel>[0];

/** Name of a service in lists: the alias with the plan (or domain) below it, or just the plan. */
@Component({
  selector: 'framework-service-name',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-inline-flex flex-column mw-100 lh-sm', '[title]': 'title()' },
  templateUrl: './service-name.component.html',
})
export class ServiceNameComponent {
  readonly service = input.required<NamedService>();
  readonly strong = input(false, { transform: booleanAttribute });

  protected readonly name = computed(() => resolveServiceDisplayLabel(this.service()));
  protected readonly secondary = computed(() => resolveServiceSecondaryLabel(this.service()));
  protected readonly title = computed(() => {
    const secondary = this.secondary();

    return secondary ? `${this.name()} (${secondary})` : this.name();
  });
}
