import { TestBed } from '@angular/core/testing';

import { CONTRIBUTOR_UIS } from './contributor-uis.token';

describe('CONTRIBUTOR_UIS', () => {
  it('is empty where an application provides none', () => {
    expect(TestBed.inject(CONTRIBUTOR_UIS)).toEqual([]);
  });
});
