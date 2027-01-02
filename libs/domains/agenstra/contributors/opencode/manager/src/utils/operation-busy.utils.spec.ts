import { isOperationBusy, operationBusyError } from './operation-busy.utils';

describe('operationBusyError', () => {
  it('is recognised, other errors are not', () => {
    expect(isOperationBusy(operationBusyError())).toBe(true);
    expect(isOperationBusy(new Error('other'))).toBe(false);
    expect(isOperationBusy('text')).toBe(false);
  });
});
