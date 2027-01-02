import { TestBed } from '@angular/core/testing';
import { Subject, throwError } from 'rxjs';

import { ALERTS_POLL_MS } from '../../constants/alert-manager.constants';
import {
  type AlertMocks,
  CHANNEL,
  createAlertService,
  provideAlertManagerTesting,
} from '../../testing/alert-manager.testing';
import type { AlertLists, AlertMutation } from '../../types/alert-manager-state.types';

import { AlertManagerFacade } from './alert-manager.facade';

const SERVICE = { subscriptionId: 'sub-1', itemId: 'item-1' };

describe('alert manager effects', () => {
  let service: AlertMocks;
  let facade: AlertManagerFacade;

  beforeEach(() => {
    service = createAlertService();
    TestBed.configureTestingModule({ providers: provideAlertManagerTesting(service) });
    facade = TestBed.inject(AlertManagerFacade);
  });

  it('keeps the open service current until the tab is closed', () => {
    jest.useFakeTimers();
    facade.enterService(SERVICE, true);
    expect(service['getOverview']).toHaveBeenCalledWith(SERVICE, true);
    jest.advanceTimersByTime(ALERTS_POLL_MS * 2);
    expect(service['getOverview']).toHaveBeenCalledTimes(3);
    facade.clear();
    jest.advanceTimersByTime(ALERTS_POLL_MS * 2);
    expect(service['getOverview']).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('does not load a service that nobody opened', () => {
    facade.reloadOverview();
    expect(service['getOverview']).not.toHaveBeenCalled();
  });

  it('words a failure of the overview', () => {
    const errors: Array<string | null> = [];

    service['getOverview'].mockReturnValue(throwError(() => ({ error: { message: 'Nope' } })));
    facade.overviewError$.subscribe((error) => errors.push(error));
    facade.enterService(SERVICE, false);
    expect(errors.at(-1)).toBe('Nope');
  });

  it('takes only the latest answer of a list, lists do not end each other', () => {
    const [older, newer] = [new Subject(), new Subject()];
    const seen: AlertLists['channels'][] = [];

    facade.list$('channels').subscribe((list) => seen.push(list));
    service['listChannels'].mockReturnValueOnce(older).mockReturnValueOnce(newer);
    facade.load({ kind: 'channels', adminMode: false });
    facade.load({ kind: 'channels', adminMode: false });
    facade.load({ kind: 'presets', adminMode: false });
    facade.clearLists('presets');
    older.next([]);
    expect(seen.at(-1)?.isLoading).toBe(true);
    newer.next([CHANNEL]);
    expect(seen.at(-1)).toMatchObject({ items: [CHANNEL], isLoading: false });
  });

  it('ends the request of an emptied list and goes on after a failure', () => {
    const late = new Subject();
    const seen: AlertLists['datasets'][] = [];

    facade.list$('datasets').subscribe((list) => seen.push(list));
    service['listDatasets'].mockReturnValueOnce(late).mockReturnValueOnce(throwError(() => new Error('x')));
    facade.load({ kind: 'datasets', adminMode: false, service: SERVICE });
    facade.clearLists('datasets');
    late.next([{}]);
    expect(seen.at(-1)).toMatchObject({ items: [], isLoading: false });
    facade.load({ kind: 'datasets', adminMode: false, service: SERVICE });
    expect(seen.at(-1)?.error).toContain('request failed');
    facade.load({ kind: 'datasets', adminMode: false, service: SERVICE });
    expect(seen.at(-1)).toMatchObject({ error: null, isLoading: false });
  });

  const channelId = 'channel-1';
  const presetId = 'preset-1';
  const mutations: Array<[AlertMutation, string, unknown[]]> = [
    [{ type: 'saveRule', service: SERVICE, ruleId: null, rule: {} as never }, 'saveRule', [SERVICE, null, {}, true]],
    [{ type: 'deleteRule', service: SERVICE, ruleId: 'r' }, 'deleteRule', [SERVICE, 'r', true]],
    [
      { type: 'setRuleEnabled', service: SERVICE, ruleId: 'r', enabled: false },
      'setRuleEnabled',
      [SERVICE, 'r', false, true],
    ],
    [{ type: 'muteRule', service: SERVICE, ruleId: 'r', minutes: 60 }, 'muteRule', [SERVICE, 'r', 60, true]],
    [{ type: 'createChannel', channel: {} }, 'createChannel', [{}, true]],
    [{ type: 'updateChannel', channelId, channel: {} }, 'updateChannel', [channelId, {}, true]],
    [{ type: 'deleteChannel', channelId }, 'deleteChannel', [channelId, true]],
    [{ type: 'setDefaultChannel', channelId }, 'setDefaultChannel', [channelId, true]],
    [{ type: 'requestCode', channelId }, 'requestCode', [channelId, true]],
    [{ type: 'confirmChannel', channelId, code: '1' }, 'confirmChannel', [channelId, '1', true]],
    [{ type: 'rotateSecret', channelId }, 'rotateSecret', [channelId, true]],
    [{ type: 'testChannel', channelId }, 'testChannel', [channelId, true]],
    [{ type: 'savePreset', presetId, preset: {} as never }, 'savePreset', [presetId, {}, true]],
    [{ type: 'deletePreset', presetId, keepRules: true }, 'deletePreset', [presetId, true, true]],
    [{ type: 'assignPreset', presetId, itemIds: ['i'] }, 'assignPreset', [presetId, ['i'], true]],
    [{ type: 'applyPresetUpdate', presetId, itemId: 'i' }, 'applyPresetUpdate', [presetId, 'i', true]],
    [{ type: 'detachPreset', presetId, itemId: 'i', keepRules: false }, 'detachPreset', [presetId, 'i', false, true]],
    [
      { type: 'changePresetServices', presetId, added: ['a'], removed: ['b'], keepRules: true },
      'changePresetServices',
      [presetId, expect.objectContaining({ added: ['a'], removed: ['b'], keepRules: true }), true],
    ],
  ];

  it.each(mutations)('runs %j', (mutation, method, parameters) => {
    const done = jest.fn();

    facade.run(mutation, true).subscribe(done);
    expect(service[method]).toHaveBeenCalledWith(...parameters);
    expect(done).toHaveBeenCalledWith(expect.objectContaining({ error: null }));
    expect(done.mock.calls[0][0].channel !== null).toBe(
      ['createChannel', 'updateChannel', 'setDefaultChannel', 'requestCode', 'confirmChannel', 'rotateSecret'].includes(
        method,
      ),
    );
  });
});
