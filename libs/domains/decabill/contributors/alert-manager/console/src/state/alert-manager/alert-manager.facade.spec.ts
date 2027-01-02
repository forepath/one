import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { firstValueFrom, Subject } from 'rxjs';

import {
  type AlertMocks,
  CHANNEL,
  createAlertService,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';
import type { AlertMutationOutcome } from '../../types/alert-manager-state.types';

import { AlertManagerFacade } from './alert-manager.facade';
import { selectAlertOutcome } from './alert-manager.selectors';

describe('AlertManagerFacade', () => {
  let service: AlertMocks;
  let facade: AlertManagerFacade;

  beforeEach(() => {
    service = createAlertService();
    TestBed.configureTestingModule({ providers: provideAlertManagerTesting(service) });
    facade = TestBed.inject(AlertManagerFacade);
  });

  it('loads and empties lists', async () => {
    facade.load({ kind: 'channels', adminMode: true, userId: 'user-1' });
    expect(service['listChannels']).toHaveBeenCalledWith(true, 'user-1');
    await expect(firstValueFrom(facade.list$('channels'))).resolves.toMatchObject({ items: [CHANNEL], total: 1 });
    facade.clearLists('channels');
    await expect(firstValueFrom(facade.list$('channels'))).resolves.toMatchObject({ items: [], total: 0 });
  });

  it('gives every change its own answer and keeps no secret', async () => {
    const [first, second] = [new Subject(), new Subject()];
    const outcomes: AlertMutationOutcome[][] = [[], []];

    service['rotateSecret'].mockReturnValueOnce(first).mockReturnValueOnce(second);
    outcomes.forEach((seen) =>
      facade.run({ type: 'rotateSecret', channelId: 'channel-1' }, false).subscribe((outcome) => seen.push(outcome)),
    );
    second.next({ ...CHANNEL, signingSecret: 'two' });
    first.next({ ...CHANNEL, signingSecret: 'one' });

    expect(outcomes.map((seen) => seen.map(({ channel }) => channel?.signingSecret))).toEqual([['one'], ['two']]);
    await expect(firstValueFrom(TestBed.inject(Store).select(selectAlertOutcome))).resolves.toBeNull();
  });

  it('opens a service and leaves it', async () => {
    facade.enterService({ subscriptionId: 'sub-1', itemId: 'item-1' }, false);
    await expect(firstValueFrom(facade.overview$)).resolves.not.toBeNull();
    facade.reloadOverview();
    expect(service['getOverview']).toHaveBeenCalledTimes(2);
    facade.clear();
    await expect(firstValueFrom(facade.overview$)).resolves.toBeNull();
  });
});
