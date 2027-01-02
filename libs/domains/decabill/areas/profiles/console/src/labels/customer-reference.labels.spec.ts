import {
  customerReferenceKindLabel,
  customerReferenceRouteLabel,
  referencesErrorMessage,
} from './customer-reference.labels';

describe('labels of references', () => {
  it('names every kind', () => {
    expect((['order', 'contract', 'project', 'buyer'] as const).map(customerReferenceKindLabel)).toEqual([
      'Purchase order',
      'Contract',
      'Project',
      'Buyer reference',
    ]);
  });

  it('prefers the message of the server', () => {
    expect(referencesErrorMessage({ error: { message: ['a', 'b'] }, message: 'Http failure' })).toBe('a, b');
    expect(referencesErrorMessage({ error: { message: 'In use' } })).toBe('In use');
    expect(referencesErrorMessage({ message: 'Http failure' })).toBe('Http failure');
    expect(referencesErrorMessage(null)).toBe('The request failed. Please try again.');
  });

  it('shows the recipient of invoices on one line', () => {
    const route = (cc: string[]) => ({ notificationRoute: { email: 'po@example.com', cc } });

    expect(customerReferenceRouteLabel(route(['a@example.com']))).toBe('po@example.com (+1 CC)');
    expect(customerReferenceRouteLabel(route([]))).toBe('po@example.com');
    expect(customerReferenceRouteLabel({ notificationRoute: null })).toBe('');
  });
});
