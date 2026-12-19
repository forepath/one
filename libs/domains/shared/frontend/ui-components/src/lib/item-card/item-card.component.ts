import { booleanAttribute, ChangeDetectionStrategy, Component, input } from '@angular/core';

import { FpcListHeaderComponent } from '../list-header/list-header.component';

/**
 * One editable entry of a repeated form group (e.g. an invoice / offer line item): a bordered,
 * rounded box whose header is an edge-to-edge, non-sticky `fpc-list-header` and whose body is
 * padded. Without a `title` the box has no header row. With `flush` the body has no padding, so content such as a
 * flush `fpc-list` runs edge to edge under the header.
 *
 * Slots:
 * - default - the entry's fields (and e.g. its totals summary)
 * - `[fpcItemCardTitle]` - rich content after the title (badges, hints)
 * - `[fpcItemCardActions]` - trailing header controls (e.g. a remove button)
 */
@Component({
  selector: 'fpc-item-card',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FpcListHeaderComponent],
  host: { class: 'fpc-item-card', '[class.fpc-item-card--flush]': 'flush()' },
  templateUrl: './item-card.component.html',
  styleUrl: './item-card.component.scss',
})
export class FpcItemCardComponent {
  readonly title = input('');
  readonly flush = input(false, { transform: booleanAttribute });
}
