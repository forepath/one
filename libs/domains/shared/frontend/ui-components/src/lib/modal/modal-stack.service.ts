import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';

/** The open modals of the page. A modal that covers the others is the only one that is visible and reacts to Escape. */
@Injectable({ providedIn: 'root' })
export class FpcModalStackService {
  private readonly document = inject(DOCUMENT);
  private readonly modals = new Set<object>();
  private readonly covering = signal<object | null>(null);
  private focused: Element | null = null;

  isCovered(modal: object): boolean {
    const covering = this.covering();

    return covering !== null && covering !== modal;
  }

  add(modal: object, coversOthers: boolean): void {
    this.modals.add(modal);
    this.document.body.classList.add('modal-open');

    if (!coversOthers) return;

    this.focused = this.document.activeElement;
    this.covering.set(modal);
  }

  /** The page scrolls again once no modal is left. Returns what had the focus before the modal covered the others. */
  remove(modal: object): HTMLElement | null {
    this.modals.delete(modal);

    if (this.modals.size === 0) this.document.body.classList.remove('modal-open');

    if (this.covering() !== modal) return null;

    const { focused } = this;

    this.focused = null;
    this.covering.set(null);

    return focused instanceof HTMLElement && focused.isConnected ? focused : null;
  }
}
