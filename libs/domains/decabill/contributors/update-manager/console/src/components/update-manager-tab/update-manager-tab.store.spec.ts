import { TestBed } from '@angular/core/testing';

import { UpdateManagerFacade } from '../../state/update-manager/update-manager.facade';
import { createUpdateManagerFacade, OVERVIEW } from '../../testing/update-manager.testing';

import { UpdateManagerTabStore } from './update-manager-tab.store';

describe('UpdateManagerTabStore', () => {
  it('follows the server and keeps a choice until the server reports another mode', () => {
    const facade = createUpdateManagerFacade();

    facade.overview$.next(null);
    TestBed.configureTestingModule({
      providers: [UpdateManagerTabStore, { provide: UpdateManagerFacade, useValue: facade }],
    });

    const { automaticMode } = TestBed.inject(UpdateManagerTabStore);
    const report = (automaticUpdates: typeof OVERVIEW.automaticUpdates): void => {
      facade.overview$.next({ ...OVERVIEW, automaticUpdates });
      TestBed.tick();
    };

    report('all');
    expect(automaticMode()).toBe('all');

    automaticMode.set('off');
    report('all');
    expect(automaticMode()).toBe('off');

    report('security');
    expect(automaticMode()).toBe('security');
  });
});
