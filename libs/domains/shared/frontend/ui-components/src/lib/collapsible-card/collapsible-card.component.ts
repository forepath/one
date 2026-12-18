import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  EnvironmentProviders,
  inject,
  InjectionToken,
  input,
  makeEnvironmentProviders,
  model,
  output,
} from '@angular/core';

import { FpcBadgeComponent } from '../badge/badge.component';
import { FpcButtonComponent } from '../button/button.component';
import { FpcItemCardComponent } from '../item-card/item-card.component';

/** Texts of the toggle; provide localized ones app-wide with {@link provideFpcCollapsibleCardLabels}. Inputs win. */
export interface FpcCollapsibleCardLabels {
  show: string;
  hide: string;
}

const DEFAULT_LABELS: FpcCollapsibleCardLabels = { show: 'Show', hide: 'Hide' };

export const FPC_COLLAPSIBLE_CARD_LABELS = new InjectionToken<FpcCollapsibleCardLabels>('FPC_COLLAPSIBLE_CARD_LABELS', {
  providedIn: 'root',
  factory: () => DEFAULT_LABELS,
});

/** App-wide (localized) toggle texts, e.g. in `app.config.ts` with `$localize`. */
export function provideFpcCollapsibleCardLabels(labels: Partial<FpcCollapsibleCardLabels>): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: FPC_COLLAPSIBLE_CARD_LABELS, useValue: { ...DEFAULT_LABELS, ...labels } },
  ]);
}

/** Interactive elements in the header that keep their own click (they never toggle the card). */
const OWN_CLICK_SELECTOR = 'a, button, input, select, textarea, label, [role="button"], [role="switch"]';

/**
 * Titled card whose body is collapsed by default, for optional sections (form settings, defaults, registries). The
 * whole header toggles it; the chevron button is the keyboard / screen reader control (`aria-expanded`) and flips
 * with the state. `[(expanded)]` keeps the state outside (e.g. across a modal swap that re-renders the card).
 *
 * Slots: `[fpcCollapsibleCardTitle]` (after the title, e.g. a status badge), `[fpcCollapsibleCardActions]` (header
 * actions in front of the chevron; their clicks do not toggle). `warning` shows a warning badge in front of the title.
 */
@Component({
  selector: 'fpc-collapsible-card',
  standalone: true,
  imports: [FpcBadgeComponent, FpcButtonComponent, FpcItemCardComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-collapsible-card d-block', '[class.fpc-collapsible-card--flush]': 'flush()' },
  templateUrl: './collapsible-card.component.html',
  styleUrl: './collapsible-card.component.scss',
})
export class FpcCollapsibleCardComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly labels = inject(FPC_COLLAPSIBLE_CARD_LABELS);

  readonly title = input.required<string>();
  /** Element id of the collapsible body; unique per page (e.g. prefixed with the form). */
  readonly collapseId = input.required<string>();
  /** Open state; collapsed by default. */
  readonly expanded = model(false);
  /** Opens the body while true (e.g. a field inside needs attention); the toggle still works afterwards. */
  readonly forceOpen = input(false, { transform: booleanAttribute });
  /** Body without padding: content stretches edge to edge (e.g. a nested data table). */
  readonly flush = input(false, { transform: booleanAttribute });
  /** Warning badge in front of the title (the text is its tooltip and accessible name); none when empty. */
  readonly warning = input<string | null>(null);
  readonly showLabel = input<string | null>(null);
  readonly hideLabel = input<string | null>(null);
  /** Emits after the body was collapsed. */
  readonly collapsed = output<void>();

  readonly toggleLabel = computed(() =>
    this.expanded() ? (this.hideLabel() ?? this.labels.hide) : (this.showLabel() ?? this.labels.show),
  );

  constructor() {
    effect(() => {
      if (this.forceOpen()) {
        this.expanded.set(true);
      }
    });
  }

  toggle(): void {
    const next = !this.expanded();

    this.expanded.set(next);

    if (!next) {
      this.collapsed.emit();
    }
  }

  /** A click in this card's own header toggles (title, free space, chevron); other header controls keep theirs. */
  onCardClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const header = target?.closest('.fpc-item-card__header');

    if (!header || header.closest('fpc-collapsible-card') !== this.host.nativeElement) {
      return;
    }

    const control = target?.closest(OWN_CLICK_SELECTOR);

    if (control && header.contains(control) && !control.closest('.fpc-collapsible-card__toggle')) {
      return;
    }

    this.toggle();
  }
}
