import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, type Observable, of } from 'rxjs';

import { CATALOG_SEARCH_DELAY_MS } from '../../constants/editor.constants';
import type { CatalogOption } from '../../types/editor.types';

import { CatalogSearchStore } from './catalog-search.store';

@Injectable()
class FruitSearchStore extends CatalogSearchStore<string, 'left' | 'right'> {
  readonly searches: string[] = [];
  kept: readonly string[] = [];
  answer: Observable<string[]> = of(['apple', 'pear']);

  describe(item: string): CatalogOption {
    return { key: item, label: item.toUpperCase() };
  }

  protected searchCatalog(term: string): Observable<string[]> {
    this.searches.push(term);

    return this.answer;
  }

  protected keepItems(items: readonly string[]): void {
    this.kept = items;
  }

  protected filterFor(field: 'left' | 'right', items: readonly string[]): readonly string[] {
    return field === 'left' ? items : items.filter((item) => item !== 'pear');
  }
}

describe('CatalogSearchStore', () => {
  let store: FruitSearchStore;

  beforeEach(() => {
    jest.useFakeTimers();
    TestBed.configureTestingModule({ providers: [FruitSearchStore] });
    store = TestBed.inject(FruitSearchStore);
  });

  afterEach(() => jest.useRealTimers());

  it('searches once when somebody stops typing, and opens only this field', () => {
    store.search('left', 'a');
    store.search('left', ' ap ');
    expect(store.isLoading('left')).toBe(true);
    expect(store.isLoading('right')).toBe(false);
    jest.advanceTimersByTime(CATALOG_SEARCH_DELAY_MS);

    expect(store.searches).toEqual(['ap']);
    expect(store.queryOf('left')).toBe(' ap ');
    expect(store.listSuggestions('left')).toEqual(['apple', 'pear']);
    expect(store.listSuggestions('right')).toEqual(['apple']);
    expect([store.isOpen('left'), store.isOpen('right'), store.isLoading('left')]).toEqual([true, false, false]);
    expect(store.kept).toEqual(['apple', 'pear']);
  });

  it('stays closed without anything to choose', () => {
    store.answer = of([]);
    store.search('left', 'x');
    jest.advanceTimersByTime(CATALOG_SEARCH_DELAY_MS);
    store.setOpen('left', true);

    expect(store.isOpen('left')).toBe(false);
  });

  it('searches for nothing without a text', () => {
    store.search('left', ' ');
    jest.advanceTimersByTime(CATALOG_SEARCH_DELAY_MS);

    expect(store.searches).toEqual([]);
    expect(store.isLoading('left')).toBe(false);
  });

  it('forgets everything when a field is cleared', () => {
    store.answer = NEVER;
    store.search('left', 'a');
    jest.advanceTimersByTime(CATALOG_SEARCH_DELAY_MS);
    store.clear('left');

    expect([store.queryOf('left'), store.isLoading('left'), store.isOpen('left')]).toEqual(['', false, false]);
    expect(store.listSuggestions('left')).toEqual([]);
  });
});
