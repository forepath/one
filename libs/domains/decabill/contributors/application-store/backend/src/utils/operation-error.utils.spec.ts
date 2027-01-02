import { OperationError } from './operation-error.utils';

describe('OperationError', () => {
  it('carries a text for the customer', () => {
    expect(new OperationError('Docker is missing')).toMatchObject({
      name: 'OperationError',
      message: 'Docker is missing',
    });
  });
});
