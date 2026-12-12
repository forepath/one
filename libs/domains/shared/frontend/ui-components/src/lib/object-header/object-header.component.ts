import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { FpcBreadcrumbItemComponent } from '../breadcrumb-item/breadcrumb-item.component';
import { FpcBreadcrumbsComponent } from '../breadcrumbs/breadcrumbs.component';
import { FpcButtonComponent } from '../button/button.component';
import { FpcDensityService } from '../density/density.service';
import { FpcDropdownComponent } from '../dropdown/dropdown.component';
import { FpcDropdownItemComponent } from '../dropdown-item/dropdown-item.component';
import { FpcMenuItem } from '../menu/menu.types';
import { FpcPageHeaderDensity } from '../page-header/page-header.component';

/**
 * One crumb of an object header (the last one is the current object and has no link). Linked ancestors render as
 * `fpc-breadcrumb-item`s (collapsible into the trail's "…" menu); link-less ancestors stay plain text.
 */
export interface FpcCrumb {
  label: string;
  link?: string | readonly unknown[] | null;
  queryParams?: Record<string, string | number | boolean | null> | null;
  /** Tooltip; defaults to the label. */
  title?: string;
  /** Optional muted kind icon (Bootstrap Icons name without `bi-`). */
  icon?: string | null;
  /** Show only the icon (the label stays the accessible name / tooltip), e.g. a leading "home" crumb. */
  iconOnly?: boolean;
}

/**
 * Header of an object page (Proxmox-style): breadcrumbs, name, status badges, primary
 * actions and an icon-only "More" menu, then (default slot) the object's tab bar. Density follows
 * `FpcDensityService` unless `density` is set.
 *
 * The padded, tinted head block (crumbs + title row) is one group; the tab slot sits below it
 * full-bleed (no inset), like `fpc-page-header` followed by a sibling `fpc-tab-group`.
 *
 * Slots: `[fpcObjectHeaderBadges]` (status / role badges after the name), `[fpcObjectHeaderMeta]` (a meta line under
 * the name inside the head block, e.g. the object's kind), `[fpcObjectHeaderActions]`
 * (primary `fpc-button`s, icon-only with `ariaLabel` + `title`), default (tabs below the head).
 */
@Component({
  selector: 'fpc-object-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FpcBreadcrumbsComponent,
    FpcBreadcrumbItemComponent,
    FpcButtonComponent,
    FpcDropdownComponent,
    FpcDropdownItemComponent,
  ],
  host: {
    class: 'fpc-object-header',
    '[class.fpc-object-header--compact]': 'resolvedDensity() === "compact"',
  },
  templateUrl: './object-header.component.html',
  styleUrl: './object-header.component.scss',
})
export class FpcObjectHeaderComponent {
  private readonly densityService = inject(FpcDensityService);

  readonly title = input('');
  readonly subtitle = input<string | null>(null);
  readonly crumbs = input<readonly FpcCrumb[]>([]);
  /** A pending (draft) change on this object. */
  readonly mark = input(false);
  readonly markLabel = input('Changed in the draft');
  readonly moreItems = input<readonly FpcMenuItem[]>([]);
  readonly moreLabel = input('More');
  readonly breadcrumbsLabel = input('Breadcrumb');
  /** `null` follows the app density. */
  readonly density = input<FpcPageHeaderDensity | null>(null);

  readonly moreSelect = output<FpcMenuItem>();

  protected readonly resolvedDensity = computed<FpcPageHeaderDensity>(
    () => this.density() ?? (this.densityService.isCompact() ? 'compact' : 'default'),
  );
}
