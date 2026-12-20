import { signal } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';

/** A page that may hold unsaved edits (template, building block and document editors). */
export interface DocumentUnsavedChanges {
  /** True to leave; a page with unsaved edits asks first. */
  canDeactivate(): boolean | Promise<boolean>;
}

/** Asks before leaving a page with unsaved edits. */
export const documentUnsavedChangesGuard: CanDeactivateFn<DocumentUnsavedChanges> = (component) =>
  component?.canDeactivate ? component.canDeactivate() : true;

/** State of the "leave without saving?" dialog of one page. */
export class UnsavedChangesPrompt {
  readonly open = signal(false);
  private resolver: ((leave: boolean) => void) | null = null;

  /** Opens the dialog; resolves true when the user discards the changes. */
  ask(): Promise<boolean> {
    this.resolver?.(false);

    return new Promise<boolean>((resolve) => {
      this.resolver = resolve;
      this.open.set(true);
    });
  }

  answer(leave: boolean): void {
    const resolve = this.resolver;

    this.resolver = null;
    this.open.set(false);
    resolve?.(leave);
  }

  /** Leaves at once when clean, else asks. */
  confirmLeave(dirty: boolean): boolean | Promise<boolean> {
    return dirty ? this.ask() : true;
  }
}
