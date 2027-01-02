import { render, setup } from '../../testing/application-store-views.testing';
import { envField, installation, template } from '../../testing/application-store.testing';

import { AppInstallSettingsComponent } from './app-install-settings.component';

describe('AppInstallSettingsComponent', () => {
  beforeEach(() => setup());

  const env = [
    envField('MAIL', { type: 'email', required: true }),
    envField('SIZE', { type: 'enum', options: [{ value: 'small', label: null }], defaultValue: 'small' }),
    envField('SIGN_UP', { type: 'boolean' }),
    envField('PASSWORD', { secret: true, generated: true, editable: 'advanced' }),
  ];

  it('shows a control per entry, the advanced ones apart', () => {
    const { page, el } = render(AppInstallSettingsComponent, { template: template({ env }), values: {} });

    expect(page.fields().store.map(({ key }) => key)).toEqual(['MAIL', 'SIZE', 'SIGN_UP']);
    expect(page.fields().advanced.map(({ key }) => key)).toEqual(['PASSWORD']);
    expect(env.map((field) => page.inputType(field))).toEqual(['email', 'text', 'text', 'password']);
    expect(page.placeholder(env[3])).toContain('generate a random value');
    expect(el.querySelector('[data-testid="app-install-regenerate-PASSWORD"]')).toBeNull();
  });

  it('can generate a value again for an installed application', () => {
    const regenerate: string[] = [];
    const { page, el } = render(AppInstallSettingsComponent, {
      template: template({ env }),
      values: {},
      installation: installation(),
      regenerate,
      openAdvanced: true,
    });

    expect(el.querySelector('[data-testid="app-install-regenerate-PASSWORD"]')).not.toBeNull();
    expect(page.placeholder(env[3])).toContain('keep it');
    page.toggleRegenerate('PASSWORD', true);
    page.toggleRegenerate('PASSWORD', true);
    expect(regenerate).toEqual(['PASSWORD']);
    page.toggleRegenerate('PASSWORD', false);
    expect(regenerate).toEqual([]);
  });

  it('says when nothing has to be set', () => {
    const { page, el } = render(AppInstallSettingsComponent, { template: template(), values: {} });

    expect(el.textContent).toContain(page.t.noSettings);
  });
});
