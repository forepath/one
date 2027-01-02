import { TestBed } from '@angular/core/testing';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';

import {
  clearAntivirus,
  clearAntivirusNotice,
  enterAntivirus,
  loadAntivirusOverview,
  loadAntivirusQuarantine,
  runAntivirusRequest,
  selectAntivirusSection,
} from './antivirus.actions';
import { AntivirusFacade } from './antivirus.facade';

describe('AntivirusFacade', () => {
  const store = { select: jest.fn(() => of(null)), dispatch: jest.fn() };

  it('turns calls into actions', () => {
    TestBed.configureTestingModule({ providers: [AntivirusFacade, { provide: Store, useValue: store }] });

    const facade = TestBed.inject(AntivirusFacade);

    facade.enter('sub', 'item', true);
    facade.reload();
    facade.reloadQuarantine();
    facade.select({ type: 'status' });
    facade.run({ kind: 'install' }, 'install');
    facade.clearNotice();
    facade.clear();

    expect(store.dispatch.mock.calls.map(([action]) => action)).toEqual([
      enterAntivirus({ subscriptionId: 'sub', itemId: 'item', adminMode: true }),
      loadAntivirusOverview({}),
      loadAntivirusQuarantine({}),
      selectAntivirusSection({ selection: { type: 'status' } }),
      runAntivirusRequest({ request: { kind: 'install' }, key: 'install' }),
      clearAntivirusNotice(),
      clearAntivirus(),
    ]);
  });
});
