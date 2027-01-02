import { WORLD } from '../../testing/container-tab.testing';
import { byId, render } from '../../testing/swarm-views.testing';

import { RemoveComposeModalComponent } from './remove-compose-modal.component';

describe('RemoveComposeModalComponent', () => {
  const click = (selector: string) => document.querySelector<HTMLElement>(selector)?.click();

  it('deletes the data only when it is asked to, every time', () => {
    const { page, fixture } = render(RemoveComposeModalComponent, { open: true, project: WORLD.composeProjects[0] });
    const confirmed = jest.fn();

    page.confirmed.subscribe(confirmed);
    click('#cmRemoveVolumes');
    click('[data-testid="container-manager-remove-compose-submit"] button');
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    click('[data-testid="container-manager-remove-compose-submit"] button');
    expect(confirmed.mock.calls).toEqual([[true], [false]]);
  });

  it('warns about what an add-on left behind', () => {
    render(RemoveComposeModalComponent, { open: true, project: WORLD.composeProjects[3] });
    expect(byId(document.body, 'container-manager-remove-compose-left-over')?.textContent).toContain(
      'left over from Applications',
    );
  });
});
