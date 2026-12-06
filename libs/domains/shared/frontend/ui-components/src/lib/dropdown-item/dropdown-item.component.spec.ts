import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { FpcDropdownItemComponent } from './dropdown-item.component';

@Component({
  standalone: true,
  imports: [FpcDropdownItemComponent],
  template: `
    <fpc-dropdown-item id="href" href="/de/pricing" target="_blank" rel="noopener">Deutsch</fpc-dropdown-item>
    <fpc-dropdown-item id="router" routerLink="/settings">Settings</fpc-dropdown-item>
    <fpc-dropdown-item id="action">Action</fpc-dropdown-item>
    <fpc-dropdown-item id="disabled" href="/de/" [disabled]="true">Disabled</fpc-dropdown-item>
  `,
})
class HostComponent {}

describe('FpcDropdownItemComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });

    const fixture = TestBed.createComponent(HostComponent);

    fixture.detectChanges();

    const anchor = (id: string) => fixture.nativeElement.querySelector(`#${id} a`) as HTMLAnchorElement;

    return { fixture, anchor };
  }

  it('href rows keep their href, target and rel (full-page links, e.g. locale switch)', () => {
    const { anchor } = render();

    expect(anchor('href').getAttribute('href')).toBe('/de/pricing');
    expect(anchor('href').getAttribute('target')).toBe('_blank');
    expect(anchor('href').getAttribute('rel')).toBe('noopener');
    expect(anchor('href').textContent?.trim()).toBe('Deutsch');
  });

  it('routerLink rows get the router-computed href', () => {
    const { anchor } = render();

    expect(anchor('router').getAttribute('href')).toBe('/settings');
    expect(anchor('router').textContent?.trim()).toBe('Settings');
  });

  it('action rows and disabled href rows have no href', () => {
    const { anchor } = render();

    expect(anchor('action').hasAttribute('href')).toBe(false);
    expect(anchor('disabled').hasAttribute('href')).toBe(false);
  });

  it('action rows prevent the default anchor behaviour and emit selected', () => {
    const { fixture, anchor } = render();
    const item = fixture.debugElement.query((el) => el.nativeElement.id === 'action')
      .componentInstance as FpcDropdownItemComponent;
    const selected = jest.fn();

    item.selected.subscribe(selected);

    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });

    anchor('action').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(selected).toHaveBeenCalledTimes(1);
  });
});
