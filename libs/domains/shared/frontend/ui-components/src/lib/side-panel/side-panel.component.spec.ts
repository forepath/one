import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { FpcSidePanelComponent } from './side-panel.component';

@Component({
  standalone: true,
  imports: [FpcSidePanelComponent],
  template: `
    <fpc-side-panel panelId="cart-panel" ariaLabel="Cart" (closeRequested)="closed = closed + 1">
      <h2 fpcSidePanelHeader>Cart</h2>
      <p data-testid="body">Lines</p>
      <button fpcSidePanelFooter type="button">Checkout</button>
    </fpc-side-panel>
  `,
})
class HostComponent {
  closed = 0;
}

describe('FpcSidePanelComponent', () => {
  function setup() {
    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    const panel = (fixture.nativeElement as HTMLElement).querySelector('fpc-side-panel') as HTMLElement;

    return { fixture, panel };
  }

  it('renders a labelled complementary region with header, body and footer slots', () => {
    const { panel } = setup();

    expect(panel.getAttribute('role')).toBe('complementary');
    expect(panel.id).toBe('cart-panel');
    expect(panel.getAttribute('aria-label')).toBe('Cart');
    expect(panel.querySelector('.fpc-side-panel__header h2')?.textContent).toBe('Cart');
    expect(panel.querySelector('.fpc-side-panel__body [data-testid="body"]')).not.toBeNull();
    expect(panel.querySelector('.fpc-side-panel__footer button')?.textContent).toBe('Checkout');
  });

  it('requests closing on Escape, but not while a menu inside it is open', () => {
    const { fixture, panel } = setup();
    const trigger = document.createElement('button');

    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.setAttribute('aria-expanded', 'true');
    panel.appendChild(trigger);
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(fixture.componentInstance.closed).toBe(0);

    trigger.remove();
    panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(fixture.componentInstance.closed).toBe(1);
  });
});
