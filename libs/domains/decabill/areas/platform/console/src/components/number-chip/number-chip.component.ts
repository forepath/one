import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { FpcBadgeComponent, fpcCopyText } from '@forepath/shared/frontend/ui-components';

const COPIED_MS = 1500;

/** Number of the customer or employee in the top bar. A click copies it. */
@Component({
  selector: 'framework-number-chip',
  standalone: true,
  imports: [FpcBadgeComponent],
  templateUrl: './number-chip.component.html',
  styleUrl: './number-chip.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NumberChipComponent {
  readonly number = input.required<string>();
  readonly isEmployee = input(false);

  protected readonly isCopied = signal(false);
  protected readonly isHovered = signal(false);
  protected readonly isFocused = signal(false);
  protected readonly icon = computed(() => {
    if (this.isCopied()) return 'bi bi-check2';

    return this.isHovered() || this.isFocused() ? 'bi bi-copy' : 'bi bi-hash';
  });
  protected readonly copyLabel = computed(() =>
    this.isEmployee()
      ? $localize`:@@platform-copyEmployeeNumber:Copy employee number`
      : $localize`:@@platform-copyCustomerNumber:Copy customer number`,
  );
  protected readonly copiedLabel = computed(() =>
    this.isEmployee()
      ? $localize`:@@platform-employeeNumberCopied:Employee number copied`
      : $localize`:@@platform-customerNumberCopied:Customer number copied`,
  );
  protected readonly numberLabel = computed(() =>
    this.isEmployee()
      ? $localize`:@@platform-employeeNumberAria:Employee number ${this.number()}:employeeNumber:`
      : $localize`:@@platform-customerNumberAria:Customer number ${this.number()}:customerNumber:`,
  );

  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected copyNumber(): void {
    fpcCopyText(this.number());
    this.isCopied.set(true);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.isCopied.set(false), COPIED_MS);
  }

  /** A click also focuses the chip. Only the keyboard shows the icon, so it does not stay after leaving. */
  protected showFocus(event: FocusEvent): void {
    this.isFocused.set((event.target as HTMLElement | null)?.matches?.(':focus-visible') ?? false);
  }
}
