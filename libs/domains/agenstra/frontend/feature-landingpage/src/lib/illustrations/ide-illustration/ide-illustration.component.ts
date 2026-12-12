import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SharedAppIllustrationComponent } from '@forepath/shared/frontend/feature-landingpage';
import { FpcBadgeComponent, FpcLaneHeaderComponent } from '@forepath/shared/frontend/ui-components';

interface CodeLine {
  no: number;
  html: string;
  diff?: 'added' | 'removed';
}

/** Engineering scene: file tree, an editor showing the agent's diff, agent chat and Git status. */
@Component({
  selector: 'framework-portal-ide-illustration',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SharedAppIllustrationComponent, FpcBadgeComponent, FpcLaneHeaderComponent],
  templateUrl: './ide-illustration.component.html',
  styleUrl: './ide-illustration.component.scss',
})
export class IdeIllustrationComponent {
  readonly label = input.required<string>();

  protected readonly files = [
    { name: 'src', icon: 'bi-folder2-open', depth: 0, active: false, status: '' },
    { name: 'checkout', icon: 'bi-folder2-open', depth: 0.75, active: false, status: '' },
    { name: 'cart.ts', icon: 'bi-filetype-tsx', depth: 1.5, active: true, status: 'M' },
    { name: 'cart.spec.ts', icon: 'bi-filetype-tsx', depth: 1.5, active: false, status: 'M' },
    { name: 'pricing.ts', icon: 'bi-filetype-tsx', depth: 1.5, active: false, status: '' },
    { name: 'shared', icon: 'bi-folder2', depth: 0.75, active: false, status: '' },
    { name: 'package.json', icon: 'bi-filetype-json', depth: 0, active: false, status: '' },
    { name: 'README.md', icon: 'bi-markdown', depth: 0, active: false, status: '' },
  ];

  protected readonly code: CodeLine[] = [
    {
      no: 12,
      html: '<span class="sai-tok-key">export function</span> <span class="sai-tok-fn">cartTotal</span>(items: CartItem[], discount: Discount) {',
    },
    {
      no: 13,
      html: '  <span class="sai-tok-key">const</span> subtotal = items.<span class="sai-tok-fn">reduce</span>((sum, item) =&gt; sum + item.price * item.qty, 0);',
    },
    {
      no: 14,
      html: '  <span class="sai-tok-key">return</span> <span class="sai-tok-fn">applyDiscount</span>(<span class="sai-tok-fn">roundCents</span>(subtotal), discount);',
      diff: 'removed',
    },
    { no: 14, html: '  <span class="sai-tok-com">// Discount first, then round once.</span>', diff: 'added' },
    {
      no: 15,
      html: '  <span class="sai-tok-key">return</span> <span class="sai-tok-fn">roundCents</span>(<span class="sai-tok-fn">applyDiscount</span>(subtotal, discount));',
      diff: 'added',
    },
    { no: 16, html: '}' },
    { no: 17, html: '' },
    {
      no: 18,
      html: '<span class="sai-tok-key">export function</span> <span class="sai-tok-fn">roundCents</span>(value: <span class="sai-tok-key">number</span>) {',
    },
    {
      no: 19,
      html: '  <span class="sai-tok-key">return</span> Math.<span class="sai-tok-fn">round</span>(value * <span class="sai-tok-str">100</span>) / <span class="sai-tok-str">100</span>;',
    },
    { no: 20, html: '}' },
    { no: 21, html: '' },
    {
      no: 22,
      html: '<span class="sai-tok-key">export const</span> CURRENCY = <span class="sai-tok-str">&#39;EUR&#39;</span>;',
    },
  ];
}
