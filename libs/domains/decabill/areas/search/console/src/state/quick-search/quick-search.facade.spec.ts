import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import type { QuickSearchRecord } from '@decabill/search-api';
import { Subject } from 'rxjs';

import { QUICK_SEARCH_DEBOUNCE_MS } from '../../constants/quick-search.constants';
import { QuickSearchService } from '../../services/quick-search.service';

import { QuickSearchFacade } from './quick-search.facade';

describe('QuickSearchFacade', () => {
  const search = jest.fn();
  let answers: Subject<QuickSearchRecord[]>[];
  let facade: QuickSearchFacade;
  const type = (text: string, wait = QUICK_SEARCH_DEBOUNCE_MS): void => {
    facade.query.set(text);
    TestBed.tick();
    jest.advanceTimersByTime(wait);
  };
  const shop = { title: 'Acme shop', subtitle: null, number: null } as QuickSearchRecord;
  const blog = { ...shop, title: 'Acme blog' };

  beforeEach(() => {
    jest.useFakeTimers();
    answers = [];
    search.mockReset().mockImplementation(() => {
      answers.push(new Subject());

      return answers[answers.length - 1];
    });
    TestBed.configureTestingModule({
      providers: [QuickSearchFacade, { provide: QuickSearchService, useValue: { search } }],
    });
    facade = TestBed.inject(QuickSearchFacade);
  });

  afterEach(() => jest.useRealTimers());

  it('asks once for a text, and nothing for a single character', () => {
    type('a');
    expect(search).not.toHaveBeenCalled();
    expect(facade.loading()).toBe(false);

    type('acme', 0);
    type(' acme   shop ');
    expect(search.mock.calls).toEqual([['acme shop']]);
  });

  it('keeps fitting records while newer ones load', () => {
    type('acme');
    answers[0].next([shop, blog]);
    expect(facade.records()).toEqual([shop, blog]);

    type('acme blog');
    expect(facade.loading()).toBe(true);
    expect(facade.records()).toEqual([blog]);
  });

  it.each([
    [429, 'limited'],
    [500, 'error'],
  ])('says what went wrong (%s) until the next search', (status, failed) => {
    type('acme');
    answers[0].error(new HttpErrorResponse({ status }));
    expect(facade.failed()).toBe(failed);
    expect(facade.records()).toEqual([]);

    type('acme shop');
    expect(facade.failed()).toBeNull();
  });
});
