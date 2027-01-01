import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { CustomerTasksService } from './customer-tasks.service';

describe('CustomerTasksService', () => {
  const api = 'http://localhost:3200/api';
  let service: CustomerTasksService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: api } } } },
      ],
    });
    service = TestBed.inject(CustomerTasksService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('returns the items of the list', () => {
    let result: unknown;

    service.list().subscribe((tasks) => (result = tasks));
    http.expectOne(`${api}/customer-tasks`).flush({ items: [{ type: 'a.b' }] });
    expect(result).toEqual([{ type: 'a.b' }]);
  });

  it('checks and unchecks one task', () => {
    const task = { type: 'invoice.due', itemId: 'a:b' };
    const url = `${api}/customer-tasks/invoice.due/a%3Ab/check`;

    service.check(task, new Date('2026-12-31T23:00:00Z')).subscribe();

    const put = http.expectOne({ method: 'PUT', url });

    expect(put.request.body).toEqual({ until: '2026-12-31T23:00:00.000Z' });
    put.flush({});
    service.uncheck(task).subscribe();
    http.expectOne({ method: 'DELETE', url }).flush(null);
  });
});
