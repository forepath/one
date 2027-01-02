import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ENVIRONMENT } from '@forepath/decabill/frontend/util-configuration';

import { NotificationPreferencesService } from './notification-preferences.service';

describe('NotificationPreferencesService', () => {
  it('reads and changes the own preferences', () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        NotificationPreferencesService,
        { provide: ENVIRONMENT, useValue: { billing: { urls: { restApi: '/api' } } } },
      ],
    });
    const service = TestBed.inject(NotificationPreferencesService);
    const http = TestBed.inject(HttpTestingController);
    const received: unknown[] = [];

    service.get().subscribe((preferences) => received.push(preferences));
    http.expectOne({ method: 'GET', url: '/api/notification-preferences' }).flush({ customerEvents: true });
    service.update({ customerEvents: false }).subscribe((preferences) => received.push(preferences));
    const request = http.expectOne({ method: 'PATCH', url: '/api/notification-preferences' });

    expect(request.request.body).toEqual({ customerEvents: false });
    request.flush({ customerEvents: false });
    expect(received).toEqual([{ customerEvents: true }, { customerEvents: false }]);
  });
});
