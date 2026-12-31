import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';

import { FpcLaneHeaderComponent } from '../lane-header/lane-header.component';

/**
 * Title bar of one item collection (`fpc-list`, table or card grid) on a page with several
 * sections: the collection name and optional trailing controls (no item count: counters belong to the rows). Shares the
 * `fpc-lane-header` chrome so panels and board lanes read alike; put the collection's search
 * directly below it. Single-list pages do not repeat the page title: they keep only the page
 * header with the search under it. Sticky by default (inside the one lane / panel scroller, on the
 * sticky-local layer).
 *
 * **In-lane groups** (3.38 R2 / R5): sibling sections inside one lane (per volume, channel, wave, zone,
 * "Capacity", "System") are separated by `fpc-list-header` rows — they own the dividing line; no
 * `h3.h6` + manual `border-top`.
 *
 * Slots:
 * - `[fpcListHeaderTitle]` - rich content after the title (badges, hints)
 * - `[fpcListHeaderActions]` - trailing controls (usually `fpc-button size="sm"`)
 */
@Component({
  selector: 'fpc-list-header',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcLaneHeaderComponent],
  host: {
    class: 'fpc-list-header',
    '[class.fpc-list-header--sticky]': 'sticky()',
  },
  templateUrl: './list-header.component.html',
  styleUrl: './list-header.component.scss',
})
export class FpcListHeaderComponent {
  readonly title = input('');
  readonly sticky = input(true, { transform: booleanAttribute });
}
