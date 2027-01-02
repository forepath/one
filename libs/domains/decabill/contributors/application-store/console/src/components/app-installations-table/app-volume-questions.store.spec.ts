import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { containers, offers, setup } from '../../testing/application-store-views.testing';
import { SERVER_NAMES, stackVolume } from '../../testing/application-store.testing';

import { AppVolumeQuestionsStore } from './app-volume-questions.store';

describe('AppVolumeQuestionsStore', () => {
  const view = { saveLabel: 'Save', isSaving: false, error: null, confirm: jest.fn() };
  const volumes = [stackVolume()];
  let store: AppVolumeQuestionsStore;

  beforeEach(() => {
    setup([AppVolumeQuestionsStore]);
    store = TestBed.inject(AppVolumeQuestionsStore);
  });

  it('opens the dialog with the names of the servers', async () => {
    expect(store.question(view)).toBeNull();
    await expect(firstValueFrom(store.ask('swarm-1', true, volumes))).resolves.toBe(true);
    expect(containers.listServerNames).toHaveBeenCalledWith('swarm-1', true);
    expect(store.question(view)).toMatchObject({ volumes, servers: SERVER_NAMES, saveLabel: 'Save' });
    store.question(view)?.close();
    expect(store.current()).toBeNull();
  });

  it('asks without the names when they cannot be read', async () => {
    containers.listServerNames.mockRejectedValue(new Error('down'));

    await expect(firstValueFrom(store.ask('swarm-1', false, volumes))).resolves.toBe(true);
    expect(store.current()).toEqual({ volumes, servers: [] });
  });

  it('says that there is no dialog', async () => {
    offers.findDialog.mockRejectedValue(new Error('not loaded'));

    await expect(firstValueFrom(store.ask('swarm-1', false, volumes))).resolves.toBe(false);
    expect(store.current()).toBeNull();
  });
});
