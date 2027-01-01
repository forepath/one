import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { openTabFromLink } from './tab-from-link';

describe('openTabFromLink', () => {
  it('opens known tabs only, also from later links', () => {
    const queryParamMap = new BehaviorSubject(convertToParamMap({ tab: 'history' }));
    const opened: string[] = [];

    TestBed.configureTestingModule({ providers: [{ provide: ActivatedRoute, useValue: { queryParamMap } }] });
    TestBed.runInInjectionContext(() =>
      openTabFromLink({ open: 'pending', history: 'history' }, (tab) => opened.push(tab)),
    );
    queryParamMap.next(convertToParamMap({ tab: 'toString' }));
    queryParamMap.next(convertToParamMap({}));
    queryParamMap.next(convertToParamMap({ tab: 'open' }));

    expect(opened).toEqual(['history', 'pending']);
  });
});
