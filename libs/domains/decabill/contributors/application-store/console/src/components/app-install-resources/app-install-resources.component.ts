import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import {
  type HostResources,
  ResourceLimitsFieldsComponent,
  type ResourceLimitsRow,
} from '@forepath/decabill/frontend/ui-server-resources';
import { FpcItemCardComponent } from '@forepath/shared/frontend/ui-components';

import type {
  AppBindingsRequest,
  AppInstallation,
  AppStoreHostOptions,
  AppTemplate,
} from '../../types/application-store.types';
import { activeLimitRows, hostWithout } from '../../utils/app-install-form.utils';

/** Resource limits of an installation, one row per service. Edits the given `limits` in place and emits `changed`. */
@Component({
  selector: 'decabill-app-install-resources',
  imports: [FpcItemCardComponent, ResourceLimitsFieldsComponent],
  templateUrl: './app-install-resources.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class AppInstallResourcesComponent {
  readonly template = input.required<AppTemplate>();
  /** Null while loading. */
  readonly hostOptions = input<AppStoreHostOptions | null>(null);
  readonly bindings = input.required<AppBindingsRequest>();
  /** Installation being changed: its own limits are not counted twice. */
  readonly installation = input<AppInstallation | null>(null);
  readonly limits = input<ResourceLimitsRow[]>([]);
  readonly changed = output<void>();

  readonly t = {
    resources: $localize`:@@application-store-sectionResources:Resource limits`,
    resourcesHint: $localize`:@@application-store-resourcesHint:Suggested by the template. An application that needs more memory than its limit is restarted.`,
    resourcesNone: $localize`:@@application-store-resourcesNone:This application was installed without limits. It keeps running without until you set some.`,
  };

  limitRows(): ResourceLimitsRow[] {
    return activeLimitRows(this.template(), this.bindings(), this.limits());
  }

  hostResources(): HostResources | null {
    return hostWithout(this.hostOptions(), this.template(), this.installation());
  }

  withoutLimits(): boolean {
    const installation = this.installation();

    return !!installation && !installation.bindings.limits;
  }
}
