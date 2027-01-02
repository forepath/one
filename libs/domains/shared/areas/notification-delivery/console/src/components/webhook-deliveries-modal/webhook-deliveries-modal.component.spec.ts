import { TestBed } from '@angular/core/testing';
import { FpcDataTableComponent } from '@forepath/shared/frontend/ui-components';

import { createTestDelivery, provideMatchMedia, provideWebhookTokens } from '../../testing/webhooks.testing';

import { WebhookDeliveriesModalComponent } from './webhook-deliveries-modal.component';

describe('WebhookDeliveriesModalComponent', () => {
  const create = () => {
    provideMatchMedia();
    TestBed.configureTestingModule({ providers: [provideWebhookTokens()] });
    const fixture = TestBed.createComponent(WebhookDeliveriesModalComponent);
    const pages: unknown[] = [];

    fixture.componentInstance.pageChosen.subscribe((page) => pages.push(page));
    fixture.componentRef.setInput('deliveries', [createTestDelivery({ errorMessage: 'timeout' })]);
    fixture.componentRef.setInput('total', 60);
    fixture.detectChanges();
    const table = fixture.debugElement.query(
      ({ componentInstance }) => componentInstance instanceof FpcDataTableComponent,
    ).componentInstance as FpcDataTableComponent<unknown>;

    return { fixture, pages, table };
  };

  it('asks for the first page and for others', () => {
    const { fixture, pages, table } = create();

    table.page.set(2);
    fixture.detectChanges();

    expect(pages.at(0)).toMatchObject({ page: 1 });
    expect(pages.at(-1)).toMatchObject({ page: 2 });
  });

  it('shows what was sent once a row is open', () => {
    const { fixture, table } = create();

    expect(document.body.textContent).toContain('Order placed');
    expect(document.body.textContent).not.toContain('"total": 5');

    table.rowActivate.emit(createTestDelivery());
    fixture.detectChanges();
    expect(document.body.textContent).toContain('"total": 5');
    expect(document.body.textContent).toContain('timeout');
  });
});
