import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';

/** Below this width a side panel overlays the content instead of docking beside it. */
export const FPC_SIDE_PANEL_OVERLAY_QUERY = '(max-width: 1199.98px)';

/**
 * Right-hand sidebar of a console shell (to-dos, cart): the full height below the top bar, wider than the navigation
 * rail. From xl it docks beside the content; below it overlays the content (the parent must be positioned), never
 * wider than the content area (`--fpc-side-panel-inset-start` = width of the left rail) and never over the top bar.
 * Width: `--fpc-side-panel-width` (default 24rem).
 *
 * Slots: `[fpcSidePanelHeader]` (title strip, tabs, toolbars: fixed on top), default = body (scrolls on its own),
 * `[fpcSidePanelFooter]` (fixed at the bottom, e.g. totals and the main action).
 *
 * Escape inside the panel emits `closeRequested`, unless it closes an open menu inside the panel first.
 */
@Component({
  selector: 'fpc-side-panel',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'fpc-side-panel',
    role: 'complementary',
    '[attr.id]': 'panelId() || null',
    '[attr.aria-label]': 'ariaLabel() || null',
    '(keydown.escape)': 'onEscape()',
  },
  template: `
    <div class="fpc-side-panel__header">
      <ng-content select="[fpcSidePanelHeader]" />
    </div>
    <div class="fpc-side-panel__body">
      <ng-content />
    </div>
    <div class="fpc-side-panel__footer">
      <ng-content select="[fpcSidePanelFooter]" />
    </div>
  `,
  styleUrl: './side-panel.component.scss',
})
export class FpcSidePanelComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** DOM id (target of the toggle's `aria-controls`). */
  readonly panelId = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly closeRequested = output<void>();

  protected onEscape(): void {
    if (this.host.nativeElement.querySelector('[aria-haspopup][aria-expanded="true"]')) {
      return;
    }

    this.closeRequested.emit();
  }
}
