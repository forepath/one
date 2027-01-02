import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';

import { createFrameTest } from '../../testing/frame.testing';
import { FrameUrlStore } from '../console-frame/frame-url.store';

import { ConsoleSidebarComponent } from './console-sidebar.component';
import { NavigationStore } from './navigation.store';

@Component({ template: '<p data-testid="areas"></p>' })
class AreasComponent {}

describe('ConsoleSidebarComponent', () => {
  const create = async (url = '/dashboard', mayAdministrate = false) => {
    const test = createFrameTest({ hasRealRouter: true });

    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: AreasComponent }]), NavigationStore, FrameUrlStore],
    });
    test.mayAdministrate$.next(mayAdministrate);
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(ConsoleSidebarComponent);

    fixture.componentRef.setInput('customerAreas', AreasComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const find = (id: string) => root.ownerDocument.querySelector<HTMLElement>(`[data-testid="${id}"]`);

    return { ...test, fixture, root, find };
  };

  it('shows customers their pages, areas and the hint about offers', async () => {
    const { find, fixture } = await create('/offers');

    expect(find('sidebar-dashboard')?.classList).not.toContain('active');
    expect(find('sidebar-offers')?.classList).toContain('active');
    expect(find('sidebar-offers')?.querySelector('fpc-notification-indicator')).not.toBeNull();
    expect(find('areas')).not.toBeNull();
    expect(find('sidebar-account')).not.toBeNull();
    expect(find('sidebar-mode')).toBeNull();
    expect(fixture.componentInstance.width()).toMatch(/\S/);
  });

  it('shows the groups of the administration', async () => {
    const { find, fixture } = await create('/administration/overview', true);

    expect(find('sidebar-dashboard')).toBeNull();
    expect(find('sidebar-admin-administration/overview')?.classList).toContain('active');
    const group = find('sidebar-group-system');

    expect(group?.textContent).toContain('Updates need attention');
    group?.click();
    fixture.detectChanges();
    expect(find('sidebar-admin-users')).not.toBeNull();
    expect(find('sidebar-group-system')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('switches the mode', async () => {
    const { find, fixture } = await create('/administration/overview', true);
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    find('sidebar-mode')?.click();
    fixture.detectChanges();
    find('sidebar-mode-user')?.click();
    expect(navigate).toHaveBeenCalledWith(['/dashboard']);
  });
});
