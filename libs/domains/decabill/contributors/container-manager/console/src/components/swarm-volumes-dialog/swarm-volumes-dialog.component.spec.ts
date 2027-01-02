import type { SwarmVolumesQuestion } from '@decabill/container-manager-api';

import { stackVolume } from '../../testing/container-swarms.testing';
import { byId, configure, render, useSwarmViews } from '../../testing/swarm-views.testing';

import { SwarmVolumesDialogComponent } from './swarm-volumes-dialog.component';

describe('SwarmVolumesDialogComponent', () => {
  useSwarmViews();

  const question = (over: Partial<SwarmVolumesQuestion> = {}): SwarmVolumesQuestion => ({
    volumes: [stackVolume()],
    servers: [
      { itemId: 'item-1', name: 'web-1' },
      { itemId: 'item-2', name: 'web-2' },
    ],
    saveLabel: 'Install',
    isSaving: false,
    error: null,
    confirm: jest.fn(),
    close: jest.fn(),
    ...over,
  });
  const save = () => byId(document.body, 'container-swarm-stack-volumes-save')?.querySelector('button');

  it('is open while there is a question', () => {
    configure();
    const { fixture } = render(SwarmVolumesDialogComponent);

    expect(save() ?? null).toBeNull();
    fixture.componentRef.setInput('context', question());
    fixture.detectChanges();
    expect(save()?.textContent).toContain('Install');
    fixture.componentRef.setInput('context', null);
    fixture.detectChanges();
    expect(document.querySelector('.modal.show')).toBeNull();
    // Fades out as it was.
    expect(save()?.textContent).toContain('Install');
  });

  it('gives the answer back and keeps it after a refusal', async () => {
    configure();
    const first = question();
    const { fixture } = render(SwarmVolumesDialogComponent, { context: first });

    await fixture.whenStable();

    const server = document.querySelector<HTMLSelectElement>('#swarmVolumeServer0');

    if (!server) throw new Error('no field for the server');

    server.value = 'item-2';
    server.dispatchEvent(new Event('change'));
    save()?.click();
    expect(first.confirm).toHaveBeenCalledWith([{ key: 'db', itemId: 'item-2' }]);

    const second = { ...first, error: 'no server fits' };

    fixture.componentRef.setInput('context', second);
    fixture.detectChanges();
    expect(byId(document.body, 'container-swarm-stack-volumes-error')?.textContent).toContain('no server fits');
    expect(document.querySelector<HTMLSelectElement>('#swarmVolumeServer0')?.value).toBe('item-2');
  });

  it('tells when it is closed', () => {
    configure();
    const context = question();

    render(SwarmVolumesDialogComponent, { context });
    document.querySelector<HTMLButtonElement>('.modal .btn-close')?.click();
    expect(context.close).toHaveBeenCalled();
  });
});
