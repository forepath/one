import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';

import { provideWebhookTokens } from '../testing/webhooks.testing';

import { WebhooksService } from './webhooks.service';

describe('WebhooksService', () => {
  const setup = () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideWebhookTokens(), WebhooksService],
    });

    return { service: TestBed.inject(WebhooksService), http: TestBed.inject(HttpTestingController) };
  };

  it('loads one page and only searches with a text', () => {
    const { service, http } = setup();

    service.list({ search: '', limit: 26, offset: 0 }).subscribe();
    service.list({ search: 'shop', limit: 26, offset: 25 }).subscribe();

    http.expectOne('/api/admin/webhooks?limit=26&offset=0');
    http.expectOne('/api/admin/webhooks?limit=26&offset=25&search=shop');
  });

  it('sends the version with a change', () => {
    const { service, http } = setup();

    service.update('w1', { enabled: false }, 'v1').subscribe();
    const { request } = http.expectOne({ method: 'PUT', url: '/api/admin/webhooks/w1' });

    expect(request.headers.get('X-Entry-Version')).toBe('v1');
    expect(request.body).toEqual({ enabled: false });
  });

  it.each<[string, string, (service: WebhooksService) => Observable<unknown>]>([
    ['POST', '/api/admin/webhooks', (service: WebhooksService) => service.create({ name: 'Shop' } as never)],
    ['DELETE', '/api/admin/webhooks/w1', (service: WebhooksService) => service.delete('w1')],
    ['POST', '/api/admin/webhooks/w1/test', (service: WebhooksService) => service.test('w1')],
    ['POST', '/api/admin/webhooks/w1/rotate-secret', (service: WebhooksService) => service.rotateSecret('w1', 24)],
    ['GET', '/api/admin/webhooks/event-types', (service: WebhooksService) => service.listEventTypes()],
    [
      'GET',
      '/api/admin/webhooks/w1/deliveries?limit=25&offset=50',
      (service: WebhooksService) => service.listDeliveries('w1', 25, 50),
    ],
  ])('calls %s %s', (method, url, call) => {
    const { service, http } = setup();

    call(service).subscribe();

    expect(http.expectOne((request) => request.urlWithParams === url).request.method).toBe(method);
  });
});
