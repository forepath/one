import { render } from '../../testing/swarm-views.testing';

import { RedeployModalComponent } from './redeploy-modal.component';

describe('RedeployModalComponent', () => {
  const click = (selector: string) => document.querySelector<HTMLElement>(selector)?.click();

  it('confirms with options that start unset every time', () => {
    const { page, fixture } = render(RedeployModalComponent, { open: true, name: 'shop' });
    const confirmed = jest.fn();

    page.confirmed.subscribe(confirmed);
    expect(document.body.textContent).toContain('recreates the containers of shop');
    click('#cmRedeployPull');
    click('[data-testid="container-manager-redeploy-submit"] button');
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    click('[data-testid="container-manager-redeploy-submit"] button');
    expect(confirmed.mock.calls).toEqual([
      [{ pull: true, renewVolumes: false }],
      [{ pull: false, renewVolumes: false }],
    ]);
  });
});
