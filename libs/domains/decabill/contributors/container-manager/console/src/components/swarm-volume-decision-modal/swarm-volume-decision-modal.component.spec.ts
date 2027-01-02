import { throwError } from 'rxjs';

import { SWARM_ID, swarmVolume } from '../../testing/container-swarms.testing';
import { api, byId, configure, notify, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmVolumeDecisionModalComponent } from './swarm-volume-decision-modal.component';

describe('SwarmVolumeDecisionModalComponent', () => {
  useSwarmViews();

  const candidates = [{ itemId: 'item-2', serverName: 'web-2', source: 'docker:shop_db', bytes: 2048 }];
  const question = { state: 'question' as const, reason: 'found_data' as const, itemIds: [] };
  const open = () => {
    configure();

    return render(SwarmVolumeDecisionModalComponent, {
      open: true,
      swarmId: SWARM_ID,
      volume: swarmVolume({ state: 'question', reason: 'found_data', candidates, question }),
    });
  };

  it('takes over found data or starts empty after a choice', () => {
    const { page } = open();

    page.save();
    expect(api['decideVolume']).not.toHaveBeenCalled();
    expect(page.candidateLabel(candidates[0])).toContain('shop_db (web-2');
    expect(
      page.candidateLabel({
        itemId: 'item-2',
        serverName: 'web-2',
        source: 'volume:v',
        bytes: null,
        name: 'old_db',
      }),
    ).toBe('old_db (web-2)');
    page.choice.set('0');
    page.save();
    expect(api['decideVolume']).toHaveBeenLastCalledWith(
      SWARM_ID,
      'vol-1',
      { action: 'take_over', question, itemId: 'item-2', source: 'docker:shop_db' },
      false,
    );
    page.choice.set(page.startEmpty);
    page.save();
    expect(api['decideVolume']).toHaveBeenLastCalledWith(SWARM_ID, 'vol-1', { action: 'start_empty', question }, false);
  });

  it('names kept data the volume cannot continue with, without offering it', () => {
    configure();
    const kept = { itemId: 'item-1', serverName: 'web-1', source: 'volume:v', bytes: null, name: 'old_db' };

    render(SwarmVolumeDecisionModalComponent, {
      open: true,
      swarmId: SWARM_ID,
      volume: swarmVolume({
        state: 'question',
        reason: 'kept_data',
        candidates: [{ ...kept, usable: false }, ...candidates],
        question,
      }),
    }).fixture.detectChanges();

    expect(byId(document.body, 'container-swarm-volume-decision-unusable')?.textContent).toContain('old_db (web-1)');
    expect(document.body.querySelector('option[value="0"]')).toBeNull();
    expect(document.body.querySelector('option[value="1"]')).not.toBeNull();
  });

  it('names servers that could not be searched, and answers for exactly these', () => {
    configure();
    const asked = { ...question, unchecked: ['item-1'] };
    const { page, fixture } = render(SwarmVolumeDecisionModalComponent, {
      open: true,
      swarmId: SWARM_ID,
      volume: swarmVolume({
        state: 'question',
        reason: 'found_data',
        candidates,
        unchecked: [{ itemId: 'item-1', serverName: 'web-1' }],
        question: asked,
      }),
    });

    fixture.detectChanges();
    expect(byId(document.body, 'container-swarm-volume-decision-unchecked')?.textContent).toContain('web-1');
    page.choice.set(page.startEmpty);
    page.save();
    expect(api['decideVolume']).toHaveBeenLastCalledWith(
      SWARM_ID,
      'vol-1',
      { action: 'start_empty', question: asked },
      false,
    );
  });

  it('answers what was shown when it opened, not what a refresh brought', () => {
    const { page, fixture } = open();

    fixture.componentRef.setInput('volume', swarmVolume({ state: 'missing', reason: 'folder_empty' }));
    fixture.detectChanges();
    page.choice.set('0');
    page.save();
    expect(api['decideVolume'].mock.calls[0][2]).toMatchObject({ question, source: 'docker:shop_db' });
  });

  it('asks again when the volume waits for something else by now', () => {
    const other = { state: 'missing' as const, reason: 'folder_empty' as const, itemIds: ['item-1'] };
    const refuse = (volume: unknown) =>
      api['decideVolume'].mockReturnValueOnce(
        throwError(() => ({ error: { code: 'CONTAINER_SWARM_VOLUME_CHANGED', message: 'x', volumes: [volume] } })),
      );
    const { page } = open();

    refuse(swarmVolume({ state: 'missing', reason: 'folder_empty', question: other }));
    page.choice.set(page.startEmpty);
    page.save();
    expect(notify.error).toHaveBeenCalled();
    expect(page.open()).toBe(true);
    expect(page.choice()).toBe('');
    expect(page.reason()).toContain('emptied');

    refuse(swarmVolume());
    page.choice.set(page.startEmpty);
    page.save();
    expect(api['decideVolume'].mock.calls[1][2]).toEqual({ action: 'start_empty', question: other });
    expect(page.open()).toBe(false);
  });
});
