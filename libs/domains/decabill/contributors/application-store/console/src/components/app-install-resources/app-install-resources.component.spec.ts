import { render, setup } from '../../testing/application-store-views.testing';
import { installation, template } from '../../testing/application-store.testing';
import { limitRowsOf } from '../../utils/app-install-form.utils';

import { AppInstallResourcesComponent } from './app-install-resources.component';

describe('AppInstallResourcesComponent', () => {
  beforeEach(() => setup());

  const limits = [{ service: 'web', cpus: null, memoryBytes: 512 * 1024 ** 2, pids: null }];
  const view = (inputs: Record<string, unknown> = {}) =>
    render(AppInstallResourcesComponent, {
      template: template({ limits }),
      bindings: {},
      limits: limitRowsOf({ limits }),
      ...inputs,
    });

  it('shows one row per service', () => {
    const { page, el } = view();

    expect(page.limitRows().map(({ name }) => name)).toEqual(['web']);
    expect(el.textContent).toContain(page.t.resourcesHint);
  });

  it('shows nothing without suggestions', () => {
    expect(view({ limits: [] }).el.querySelector('[data-testid="app-install-resources"]')).toBeNull();
  });

  it('says that an application has none', () => {
    const { page, el } = view({ installation: installation() });

    expect(page.withoutLimits()).toBe(true);
    expect(el.textContent).toContain(page.t.resourcesNone);
  });
});
