import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { BillingTenantSwitchComponent } from '@forepath/decabill/frontend/feature-tenant-switch';
import { CONSOLE_CAPABILITIES } from '@forepath/decabill/frontend/util-contributor-host';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { Subject } from 'rxjs';

import { FileExplorerFacade } from '../../state/file-explorer/file-explorer.facade';
import { createTestFacade } from '../../testing/file-explorer-facade.testing';

import { FileExplorerPageComponent } from './file-explorer-page.component';

describe('FileExplorerPageComponent', () => {
  const live = new Subject<void>();
  const create = (isAllowed = true) => {
    const facade = createTestFacade();
    const capabilities = {
      homeTenantId: 'acme',
      areGlobalViewsAllowed: signal(isAllowed),
      viewableTenants: signal(['acme', 'other']),
      isFileSigningEnabled: signal(isAllowed),
      load: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: FileExplorerFacade, useValue: facade },
        { provide: CONSOLE_CAPABILITIES, useValue: capabilities },
        { provide: LiveConnection, useValue: { watch: () => live } },
      ],
    });
    const fixture = TestBed.createComponent(FileExplorerPageComponent);

    fixture.detectChanges();

    return {
      facade,
      capabilities,
      fixture,
      element: fixture.nativeElement as HTMLElement,
      tenantSwitch: fixture.debugElement.query(By.directive(BillingTenantSwitchComponent))
        ?.componentInstance as BillingTenantSwitchComponent,
    };
  };

  it('starts with the files of the own tenant', () => {
    const { facade, capabilities } = create();

    expect(capabilities.load).toHaveBeenCalled();
    expect(facade.openView.mock.calls).toEqual([['tenant', 'acme']]);
  });

  it('switches to another tenant and to all tenants', () => {
    const { facade, fixture, tenantSwitch } = create();

    expect(tenantSwitch.options().map(({ id, label }) => [id, label])).toEqual([
      ['acme', 'Acme'],
      ['other', 'Other'],
      ['unified', 'Unified'],
    ]);
    expect(tenantSwitch.activeId()).toBe('acme');
    tenantSwitch.selectTenant.emit('other');
    tenantSwitch.selectTenant.emit('unified');
    expect(facade.openView.mock.calls.slice(1)).toEqual([['tenant', 'other'], ['unified']]);

    facade.view.set('unified');
    fixture.detectChanges();
    expect(tenantSwitch.activeId()).toBe('unified');
  });

  it('loads in the background when files have changed', () => {
    const { facade } = create();

    live.next();
    expect(facade.reload).toHaveBeenCalledTimes(1);
    expect(facade.refresh).not.toHaveBeenCalled();
    expect(facade.openView).toHaveBeenCalledTimes(1);
  });

  it('offers only a refresh without signed files and other tenants', () => {
    const { facade, element, tenantSwitch } = create(false);
    const buttons = element.querySelectorAll<HTMLButtonElement>('fpc-page-header button');

    expect(tenantSwitch).toBeUndefined();
    expect(buttons).toHaveLength(1);
    buttons[0].click();
    expect(facade.refresh).toHaveBeenCalled();
  });
});
