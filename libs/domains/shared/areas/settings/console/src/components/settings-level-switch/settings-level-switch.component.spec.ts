import { TestBed } from '@angular/core/testing';
import type { SettingsOverviewResponse } from '@forepath/settings-api';

import { createTestOverview, provideMatchMedia } from '../../testing/settings.testing';

import { SettingsLevelSwitchComponent } from './settings-level-switch.component';

describe('SettingsLevelSwitchComponent', () => {
  const create = (overview: Partial<SettingsOverviewResponse> = {}) => {
    provideMatchMedia();
    const fixture = TestBed.createComponent(SettingsLevelSwitchComponent);
    const selected = jest.fn();

    fixture.componentRef.setInput('overview', createTestOverview(overview));
    fixture.componentInstance.selected.subscribe(selected);
    fixture.detectChanges();

    const choose = (id: string) => {
      document.querySelector<HTMLButtonElement>('[data-testid="settings-level-switch"] button')?.click();
      fixture.detectChanges();
      document.querySelector<HTMLButtonElement>(`[data-testid="settings-level-option-${id}"]`)?.click();
      fixture.detectChanges();
    };

    return { element: fixture.nativeElement as HTMLElement, selected, choose };
  };

  it('chooses a tenant', () => {
    const { element, selected, choose } = create();

    expect(element.querySelector('[data-testid="settings-level-switch"]')?.textContent?.trim()).toBe('All tenants');
    choose('acme');
    expect(selected).toHaveBeenCalledWith({ level: 'tenant', tenantId: 'acme' });
  });

  it('does nothing for the level that is shown already', () => {
    const { selected, choose } = create({ level: 'tenant', tenantId: 'acme' });

    choose('acme');
    expect(selected).not.toHaveBeenCalled();
  });

  it('is not there without a choice', () => {
    const { element } = create({ canManageGlobal: false, viewableTenants: ['default'] });

    expect(element.querySelector('[data-testid="settings-level-switch"]')).toBeNull();
  });
});
