import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import { FpcBadgeComponent } from '@forepath/shared/frontend/ui-components';

/** Toolchain scene: your editor with Agenstra Desktop docked beside it. */
@Component({
  selector: 'framework-portal-toolchain-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent, FpcBadgeComponent],
  templateUrl: './toolchain-illustration.component.html',
  styleUrl: './toolchain-illustration.component.scss',
})
export class ToolchainIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly code = [
    {
      no: 12,
      added: false,
      html: '<span class="sai-tok-key">export function</span> <span class="sai-tok-fn">cartTotal</span>(items, discount) {',
    },
    {
      no: 13,
      added: false,
      html: '  <span class="sai-tok-key">const</span> subtotal = <span class="sai-tok-fn">sum</span>(items);',
    },
    { no: 14, added: true, html: '  <span class="sai-tok-com">// Discount first, then round once.</span>' },
    {
      no: 15,
      added: true,
      html: '  <span class="sai-tok-key">return</span> <span class="sai-tok-fn">roundCents</span>(subtotal * (<span class="sai-tok-str">1</span> - discount));',
    },
    { no: 16, added: false, html: '}' },
    { no: 17, added: false, html: '' },
    {
      no: 18,
      added: false,
      html: '<span class="sai-tok-key">export function</span> <span class="sai-tok-fn">roundCents</span>(value) {',
    },
    {
      no: 19,
      added: false,
      html: '  <span class="sai-tok-key">return</span> Math.<span class="sai-tok-fn">round</span>(value * <span class="sai-tok-str">100</span>) / <span class="sai-tok-str">100</span>;',
    },
    { no: 20, added: false, html: '}' },
  ];
}
