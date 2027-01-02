import { formatDeliveryBody } from './delivery-body.utils';

describe('formatDeliveryBody', () => {
  it.each([
    [{ a: 1 }, '{\n  "a": 1\n}'],
    ['{"a":1}', '{\n  "a": 1\n}'],
    ['plain', 'plain'],
    [{}, '-'],
    ['  ', '-'],
    [null, '-'],
  ])('%j', (body, expected) => {
    expect(formatDeliveryBody(body)).toBe(expected);
  });
});
