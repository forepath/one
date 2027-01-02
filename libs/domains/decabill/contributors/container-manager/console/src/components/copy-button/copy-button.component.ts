import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { FpcButtonComponent } from '@forepath/shared/frontend/ui-components';

import { COPIED_MS } from '../../constants/container-manager.constants';

/** Copies a name or a tag for the Docker command line. A check mark confirms it for two seconds. */
@Component({
  selector: 'decabill-container-copy-button',
  imports: [FpcButtonComponent],
  templateUrl: './copy-button.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CopyButtonComponent {
  readonly value = input.required<string>();

  protected readonly copyLabel = $localize`:@@container-manager-copyReference:Copy name`;
  protected readonly copiedLabel = $localize`:@@container-manager-copied:Copied`;
  protected readonly copied = signal<string | null>(null);
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected async copy(): Promise<void> {
    const value = this.value();

    if (!value || !navigator.clipboard?.writeText) return;

    try {
      await navigator.clipboard.writeText(value);
      this.copied.set(value);
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.copied.set(null), COPIED_MS);
    } catch {
      // The browser refused it: without the check mark.
      this.copied.set(null);
    }
  }
}
