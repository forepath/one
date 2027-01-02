import { NgComponentOutlet } from '@angular/common';
import { Component, effect, type EnvironmentInjector, inject, input, signal } from '@angular/core';
import type { ServiceTabComponent, ServiceTabInputs } from '@forepath/decabill/frontend/util-contributor-host';
import { FpcButtonComponent, FpcEmptyStateComponent } from '@forepath/shared/frontend/ui-components';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import type { LazyServiceTab } from '../../contributors/contributor-ui.types';

/** Shows the service tab of a contributor library: loads its code and its state first. */
@Component({
  selector: 'framework-contributor-tab',
  imports: [NgComponentOutlet, FpcButtonComponent, FpcEmptyStateComponent],
  templateUrl: './contributor-tab.component.html',
  host: { class: 'flex-grow-1 min-h-0 d-flex flex-column' },
})
export class ContributorTabComponent {
  private readonly injectors = inject(ContributorInjectorsService);

  readonly tab = input.required<LazyServiceTab>();
  readonly tabInputs = input.required<ServiceTabInputs & Record<string, unknown>>();

  readonly loaded = signal<{ component: ServiceTabComponent; environmentInjector: EnvironmentInjector } | null>(null);
  readonly failed = signal(false);

  constructor() {
    effect(() => void this.load(this.tab()));
  }

  retry(): void {
    void this.load(this.tab());
  }

  private async load(tab: LazyServiceTab): Promise<void> {
    this.loaded.set(null);
    this.failed.set(false);

    try {
      const [component, environmentInjector] = await Promise.all([tab.load(), this.injectors.load(tab.ui)]);

      if (this.tab() === tab) this.loaded.set({ component, environmentInjector });
    } catch {
      if (this.tab() === tab) this.failed.set(true);
    }
  }
}
