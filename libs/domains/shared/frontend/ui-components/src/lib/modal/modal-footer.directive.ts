import { Directive, inject, TemplateRef, ViewContainerRef } from '@angular/core';

/**
 * Structural / template slot for modal footer content.
 *
 * Use `*fpcModalFooter` (or `<ng-template fpcModalFooter>`) so the footer is a template, not
 * regular projected DOM. `fpc-modal` picks these up via `contentChildren` and renders them in
 * `.modal-footer`, which keeps working under multi-root `@if` / `@else` (NG8011).
 *
 * When the anchor sits inside a `<form>`, submit controls are linked with the native `form`
 * attribute after the footer view is created.
 */
@Directive({
  selector: '[fpcModalFooter]',
  standalone: true,
})
export class FpcModalFooterDirective {
  readonly templateRef = inject(TemplateRef<unknown>);
  private readonly viewContainer = inject(ViewContainerRef);

  private static nextFormId = 0;

  /**
   * Owning form id when the footer anchor is nested inside a `<form>`. Resolved on read (when the modal links the
   * footer), not in the constructor: an anchor inside a consumer `@if` is not attached to the DOM yet when the
   * directive is created, so a lookup there would miss the form and leave footer submit buttons unlinked.
   */
  get formId(): string | null {
    const anchor = this.viewContainer.element.nativeElement as Comment | HTMLElement;
    const parent = anchor.parentElement;
    const form = parent?.closest?.('form') ?? (parent instanceof HTMLFormElement ? parent : null);

    if (!(form instanceof HTMLFormElement)) {
      return null;
    }

    if (!form.id) {
      form.id = `fpc-modal-form-${FpcModalFooterDirective.nextFormId++}`;
    }

    return form.id;
  }
}
