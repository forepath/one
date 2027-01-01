import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { QuickSearchService } from './quick-search.service';

describe('QuickSearchService', () => {
  const apiUrl = 'http://localhost:3200/api';

  it('sends the query as an encoded, capped parameter', () => {
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: apiUrl } } } }],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const received: unknown[] = [];

    TestBed.inject(QuickSearchService)
      .search(`a&b=${'x'.repeat(200)}`)
      .subscribe((items) => received.push(items));
    const request = httpMock.expectOne((candidate) => candidate.url === `${apiUrl}/quick-search`);

    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('q')).toHaveLength(100);
    expect(request.request.urlWithParams).toContain('a%26b');
    request.flush({ items: [] });
    expect(received).toEqual([[]]);
    httpMock.verify();
  });
});
