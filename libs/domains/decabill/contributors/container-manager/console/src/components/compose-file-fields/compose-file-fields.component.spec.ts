import { byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { ComposeFileFieldsComponent } from './compose-file-fields.component';

describe('ComposeFileFieldsComponent', () => {
  useSwarmViews();

  const settled = async (fixture: ReturnType<typeof render>['fixture']) => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('hides the values of the .env until they are asked for', async () => {
    configure();

    const { el, fixture } = render(ComposeFileFieldsComponent, { yaml: 'services: {}', env: 'TOKEN=secret' });

    await settled(fixture);
    expect(byId(el, 'container-manager-compose-env-masked')?.textContent).toContain('TOKEN=••••••••');
    expect(el.textContent).not.toContain('secret');
    byId(el, 'container-manager-compose-env-reveal')?.querySelector('button')?.click();
    await settled(fixture);
    expect(byId(el, 'container-manager-compose-env')?.querySelector('textarea')?.value).toBe('TOKEN=secret');
  });

  it('takes what is typed', async () => {
    configure();

    const { el, page, fixture } = render(ComposeFileFieldsComponent, { testIdPrefix: 'stack' });

    await settled(fixture);
    expect(el.textContent).toContain('No .env file');

    const editor = byId(el, 'stack-yaml')?.querySelector('textarea');

    if (!editor) throw new Error('no editor');

    editor.value = 'services: { web: {} }';
    editor.dispatchEvent(new Event('input'));
    expect(page.yaml()).toBe('services: { web: {} }');
  });
});
