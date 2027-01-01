import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { FpcSectionTabsComponent } from './section-tabs.component';

describe('FpcSectionTabsComponent', () => {
  const navigateByUrl = jest.fn();
  let fixture: ComponentFixture<FpcSectionTabsComponent>;
  const tabs = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]'));

  beforeEach(() => {
    navigateByUrl.mockClear();
    TestBed.configureTestingModule({ providers: [{ provide: Router, useValue: { navigateByUrl } }] });
    fixture = TestBed.createComponent(FpcSectionTabsComponent);
    fixture.componentRef.setInput('ariaLabel', 'Inventory');
    fixture.componentRef.setInput('active', 'articles');
    fixture.componentRef.setInput('tabs', [
      { id: 'warehouses', label: 'Warehouses', link: '/inventory' },
      { id: 'articles', label: 'Articles', link: '/inventory/articles', badge: 0, badgeLabel: 'Missing' },
      { id: 'requests', label: 'Requests', link: '/inventory/requests', badge: 3, badgeLabel: 'Open requests' },
    ]);
    fixture.detectChanges();
  });

  it('shows the pages and marks the current one', () => {
    expect(tabs().map((tab) => tab.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false']);
    expect(tabs()[1].textContent).not.toContain('0');
    expect(tabs()[2].textContent).toContain('3');
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('opens the page of another tab only', () => {
    tabs()[1].click();
    expect(navigateByUrl).not.toHaveBeenCalled();

    tabs()[2].click();
    expect(navigateByUrl).toHaveBeenCalledWith('/inventory/requests');
  });
});
