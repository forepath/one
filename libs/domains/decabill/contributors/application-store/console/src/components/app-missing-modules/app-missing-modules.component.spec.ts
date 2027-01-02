import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { api, render, setup } from '../../testing/application-store-views.testing';
import { app, template } from '../../testing/application-store.testing';
import { AppInstallChoiceStore } from '../app-install-modal/app-install-choice.store';

import { AppMissingModulesComponent } from './app-missing-modules.component';

describe('AppMissingModulesComponent', () => {
  beforeEach(() => setup([AppInstallChoiceStore]));

  it('names what the server does not have', () => {
    api['template'].mockReturnValue(of(template({ requires: { modules: ['network-manager', 'other'], host: [] } })));
    TestBed.inject(AppInstallChoiceStore).reset(app(), { subscriptionId: 'sub-1', itemId: 'item-1' }, false);
    const { el, page } = render(AppMissingModulesComponent);

    expect(el.textContent).toContain(page.t.missingModule);
    expect(el.textContent).toContain('Network');
    expect(el.textContent).toContain('other');
  });

  it('shows nothing when everything is there', () => {
    TestBed.inject(AppInstallChoiceStore).reset(app(), { subscriptionId: 'sub-1', itemId: 'item-1' }, false);

    expect(render(AppMissingModulesComponent).el.children).toHaveLength(0);
  });
});
