import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/**
 * Group of rail items inside `fpc-sidebar` with its own subheader, which stays visible while the section scrolls; the
 * collapsed rail shows a divider instead. With more than one page a slim pager follows the items (previous, `2 / 4`,
 * next) and the section keeps the height of `pageSize` rows, so a shorter last page moves nothing. The consumer loads
 * the pages.
 *
 * Two-line items use `<span class="fpc-sidebar__text"><span>Name</span><span>Second line</span></span>` instead of the
 * `span.small` label; `<span class="fpc-sidebar__state">` holds an icon-only badge at the row end (at the icon while
 * collapsed).
 */
@Component({
  selector: 'fpc-sidebar-section',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-sidebar-section', role: 'group', '[attr.aria-label]': 'label()' },
  templateUrl: './sidebar-section.component.html',
  styleUrl: './sidebar-section.component.scss',
})
export class FpcSidebarSectionComponent {
  readonly label = input.required<string>();
  /** Current page (1-based). */
  readonly page = input(1);
  readonly pageCount = input(1);
  /** Rows per page: the height kept while there are several pages. */
  readonly pageSize = input(5);
  readonly previousLabel = input('Previous page');
  readonly nextLabel = input('Next page');

  readonly pageChange = output<number>();

  protected readonly paged = computed(() => this.pageCount() > 1);

  protected go(page: number): void {
    if (page >= 1 && page <= this.pageCount()) this.pageChange.emit(page);
  }
}
