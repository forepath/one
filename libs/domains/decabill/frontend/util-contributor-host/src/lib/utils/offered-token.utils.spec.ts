import { TestBed } from '@angular/core/testing';
import { consoleOffer } from '@forepath/shared/shared/util-contributor-contract';

import { offeredToken } from './offered-token.utils';

describe('offeredToken', () => {
  it('finds the service by the name of the offer', () => {
    const offer = consoleOffer<{ name: string }>('sample', 'service');

    TestBed.configureTestingModule({ providers: [{ provide: offeredToken(offer), useValue: { name: 'a' } }] });

    expect(TestBed.inject(offeredToken(consoleOffer<{ name: string }>('sample', 'service')))).toEqual({ name: 'a' });
    expect(offeredToken(consoleOffer('sample', 'other'))).not.toBe(offeredToken(offer));
  });
});
