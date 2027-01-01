import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { FpcTabComponent } from '../tab/tab.component';
import { FpcTabGroupComponent } from '../tab-group/tab-group.component';

/** One page of an area. */
export interface FpcSectionTab {
  readonly id: string;
  readonly label: string;
  readonly link: string;
  readonly icon?: string;
  /** A number behind the label, such as open requests. Nothing is shown for 0. */
  readonly badge?: number | null;
  /** What the number means, for screen readers. */
  readonly badgeLabel?: string;
}

/** Tabs that lead to the pages of an area. */
@Component({
  selector: 'fpc-section-tabs',
  standalone: true,
  imports: [FpcTabComponent, FpcTabGroupComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-section-tabs d-block flex-shrink-0' },
  templateUrl: './section-tabs.component.html',
})
export class FpcSectionTabsComponent {
  private readonly router = inject(Router);

  readonly tabs = input.required<readonly FpcSectionTab[]>();
  readonly active = input.required<string>();
  readonly ariaLabel = input.required<string>();

  protected navigate(id: string | null): void {
    const tab = this.tabs().find((item) => item.id === id);

    if (tab && tab.id !== this.active()) void this.router.navigateByUrl(tab.link);
  }
}
