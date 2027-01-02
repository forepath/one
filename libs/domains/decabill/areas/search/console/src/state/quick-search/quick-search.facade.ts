import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { QUICK_SEARCH_MIN_LENGTH, type QuickSearchRecord } from '@decabill/search-api';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { QUICK_SEARCH_DEBOUNCE_MS } from '../../constants/quick-search.constants';
import { QuickSearchService } from '../../services/quick-search.service';
import { containsAllWords, searchWords } from '../../utils/quick-search-text.utils';

interface RecordsState {
  query: string;
  records: QuickSearchRecord[];
  failed: 'error' | 'limited' | null;
}

const NO_RECORDS: RecordsState = { query: '', records: [], failed: null };

/** The text of the search and the records found for it. Each open search has its own. */
@Injectable()
export class QuickSearchFacade {
  private readonly service = inject(QuickSearchService);

  readonly query = signal('');
  readonly text = computed(() => this.query().trim().replace(/\s+/g, ' '));

  private readonly result = toSignal(
    toObservable(this.text).pipe(
      debounceTime(QUICK_SEARCH_DEBOUNCE_MS),
      distinctUntilChanged(),
      // A newer text cancels the running request.
      switchMap((query) =>
        query.length < QUICK_SEARCH_MIN_LENGTH
          ? of({ ...NO_RECORDS, query })
          : this.service.search(query).pipe(
              map((records): RecordsState => ({ query, records, failed: null })),
              catchError((error: unknown) =>
                of<RecordsState>({
                  query,
                  records: [],
                  failed: error instanceof HttpErrorResponse && error.status === 429 ? 'limited' : 'error',
                }),
              ),
            ),
      ),
      takeUntilDestroyed(),
    ),
    { initialValue: NO_RECORDS },
  );

  readonly loading = computed(
    () => this.text().length >= QUICK_SEARCH_MIN_LENGTH && this.result().query !== this.text(),
  );
  readonly failed = computed(() => (this.loading() ? null : this.result().failed));

  /** Records of the shown text; while new ones load, those of the previous text that still match. */
  readonly records = computed(() => {
    const { records } = this.result();

    if (this.text().length < QUICK_SEARCH_MIN_LENGTH) return [];

    if (!this.loading()) return records;

    const words = searchWords(this.text());

    return records.filter((record) => containsAllWords([record.title, record.subtitle, record.number], words));
  });
}
