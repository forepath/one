import { toArticleWebhookPayload } from './inventory-event-payloads';
import { toInventoryLendingWebhookPayload } from './inventory-event-payloads';
import { toInventoryMovementWebhookPayload } from './inventory-event-payloads';
import { toWithdrawalRequestWebhookPayload } from './inventory-event-payloads';

/** Personal data and free text that must never reach a webhook payload. */
const PII_VALUES = [
  'Jane Doe',
  'jane@example.com',
  'Main Street 1',
  'B-JD 123',
  'WVWZZZ1JZXW000001',
  'B072RRE2I55',
  'private note',
  'customer visit at ACME',
  'Insurer AG',
  'CLAIM-42',
  'SN-0001',
  'jane-doe.jpg',
];

function expectNoPii(payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);

  for (const value of PII_VALUES) {
    expect(serialized).not.toContain(value);
  }
}

describe('payloads of inventory', () => {
  it('maps inventory articles, movements, lendings and withdrawal requests without personal data', () => {
    const article = toArticleWebhookPayload({
      id: 'art-1',
      articleNumber: 'A-1',
      name: 'Laptop',
      description: 'private note',
      manufacturer: 'ACME',
      purchasePriceNet: 500,
    } as never);
    const movement = toInventoryMovementWebhookPayload({
      id: 'mov-1',
      type: 'lending',
      articleId: 'art-1',
      source: { compartmentId: 'c-1', warehouseName: 'Main' },
      target: null,
      reference: 'private note',
      note: 'private note',
      serialNumbers: ['SN-0001'],
      lending: { borrowerName: 'Jane Doe' },
      performedByEmail: 'jane@example.com',
    } as never);
    const lending = toInventoryLendingWebhookPayload({
      id: 'len-1',
      article: { id: 'art-1', name: 'Laptop' },
      borrower: {
        userId: 'user-1',
        name: 'Jane Doe',
        email: 'jane@example.com',
        customerNumber: 'C-1',
        kind: 'customer',
      },
      note: 'private note',
      outstandingSerialNumbers: ['SN-0001'],
      movementIds: ['mov-1'],
    } as never);
    const request = toWithdrawalRequestWebhookPayload({
      id: 'wr-1',
      article: { id: 'art-1' },
      userId: 'user-1',
      customerEmail: 'jane@example.com',
      sourceLabel: 'Jane Doe',
      decisionNote: 'private note',
      movementIds: [],
    } as never);

    expect(article).not.toHaveProperty('description');
    expect(article).not.toHaveProperty('purchasePriceNet');
    expect(movement).toEqual(
      expect.objectContaining({
        id: 'mov-1',
        sourceCompartmentId: 'c-1',
        targetCompartmentId: null,
        serialNumberCount: 1,
      }),
    );
    expect(lending).toEqual(
      expect.objectContaining({ id: 'len-1', articleId: 'art-1', borrowerUserId: 'user-1', borrowerKind: 'customer' }),
    );
    expect(lending).not.toHaveProperty('borrower');
    expect(request).toEqual(expect.objectContaining({ id: 'wr-1', articleId: 'art-1', userId: 'user-1' }));

    for (const payload of [article, movement, lending, request]) {
      expectNoPii(payload);
    }
  });
});
