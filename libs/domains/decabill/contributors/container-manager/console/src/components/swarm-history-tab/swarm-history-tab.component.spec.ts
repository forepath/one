import { of } from 'rxjs';

import { swarmDetail } from '../../testing/container-swarms.testing';
import { api, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmHistoryTabComponent } from './swarm-history-tab.component';

describe('SwarmHistoryTabComponent', () => {
  useSwarmViews();

  it('names changes and who made them', () => {
    api['history'].mockReturnValue(
      of([
        {
          id: 'c1',
          kind: 'node.joined',
          status: 'done',
          details: { node: 'web-2' },
          error: null,
          actorUserId: null,
          asAdmin: false,
          createdAt: '2026-12-31T08:00:00.000Z',
        },
      ]),
    );
    configure();
    const { el } = render(SwarmHistoryTabComponent, { swarm: swarmDetail() });

    expect(el.textContent).toContain('Server joined');
    expect(el.textContent).toContain('web-2');
    expect(el.textContent).toContain('System');
  });
});
