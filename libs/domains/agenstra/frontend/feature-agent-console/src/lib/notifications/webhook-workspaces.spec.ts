import { TestBed } from '@angular/core/testing';
import { ClientsFacade } from '@forepath/agenstra/frontend/data-access-agent-console';
import { firstValueFrom, of } from 'rxjs';

import { listWebhookWorkspaces } from './webhook-workspaces';

describe('listWebhookWorkspaces', () => {
  it('names the workspaces', async () => {
    const clients$ = of([{ id: 'w1', name: 'Shop', endpoint: 'https://example.com' }]);

    TestBed.configureTestingModule({ providers: [{ provide: ClientsFacade, useValue: { clients$ } }] });

    await expect(TestBed.runInInjectionContext(() => firstValueFrom(listWebhookWorkspaces()))).resolves.toEqual([
      { id: 'w1', label: 'Shop' },
    ]);
  });
});
