import { NgComponentOutlet } from '@angular/common';
import { Component, effect, type EnvironmentInjector, inject, input, signal, type Type } from '@angular/core';
import { FpcButtonComponent, FpcEmptyStateComponent } from '@forepath/shared/frontend/ui-components';
import { ContributorInjectorsService } from '@forepath/shared/frontend/util-contributor-ui';

import type { LazyContributorComponent } from '../../contributors/contributor-ui.types';

/** Shows a service tab or another part of a contributor library: loads its code and its state first. */
@Component({
  selector: 'framework-contributor-tab',
  imports: [NgComponentOutlet, FpcButtonComponent, FpcEmptyStateComponent],
  templateUrl: './contributor-tab.component.html',
  host: { class: 'flex-grow-1 min-h-0 d-flex flex-column' },
})
export class ContributorTabComponent {
  private readonly injectors = inject(ContributorInjectorsService);

  readonly tab = input.required<LazyContributorComponent>();
  readonly tabInputs = input.required<Record<string, unknown>>();

  readonly loaded = signal<{ component: Type<unknown>; environmentInjector: EnvironmentInjector } | null>(null);
  readonly failed = signal(false);

  constructor() {
    effect(() => void this.load(this.tab()));
  }

  retry(): void {
    void this.load(this.tab());
  }

  private async load(tab: LazyContributorComponent): Promise<void> {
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
