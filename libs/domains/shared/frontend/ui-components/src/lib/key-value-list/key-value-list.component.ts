import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  TemplateRef,
  computed,
  contentChildren,
  inject,
  input,
} from '@angular/core';

/** One fact of `fpc-key-value-list`. */
export interface FpcKeyValueItem {
  /** Stable key; also selects a `*fpcKeyValue="key"` template for a rich value. */
  key: string;
  label: string;
  value?: string | number | boolean | null;
  /** Monospace value (ids, addresses, digests). */
  mono?: boolean;
  /** Muted text under the value. */
  hint?: string | null;
}

/** Rich value for the item with the same `key`: `<ng-template fpcKeyValue="status">…</ng-template>`. */
@Directive({ selector: 'ng-template[fpcKeyValue]', standalone: true })
export class FpcKeyValueDirective {
  readonly key = input.required<string>({ alias: 'fpcKeyValue' });
  readonly template = inject(TemplateRef);
}

/**
 * Label / value facts (Summary tabs, inspectors): a `<dl>` grid with one or two columns. Empty values
 * show `emptyText`. Density follows the app (`body.fpc-density-compact` tightens the rows).
 */
@Component({
  selector: 'fpc-key-value-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet],
  host: {
    class: 'fpc-key-value-list',
    '[class.fpc-key-value-list--two]': 'columns() === 2',
  },
  templateUrl: './key-value-list.component.html',
  styleUrl: './key-value-list.component.scss',
})
export class FpcKeyValueListComponent {
  readonly items = input<readonly FpcKeyValueItem[]>([]);
  readonly columns = input<1 | 2>(1);
  readonly emptyText = input('—');

  private readonly valueTemplates = contentChildren(FpcKeyValueDirective);
  protected readonly templates = computed(
    () => new Map(this.valueTemplates().map((directive) => [directive.key(), directive.template] as const)),
  );
}
