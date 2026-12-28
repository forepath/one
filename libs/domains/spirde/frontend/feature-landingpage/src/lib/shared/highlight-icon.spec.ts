import { highlightIconClass } from './highlight-icon';

describe('highlightIconClass', () => {
  it.each([
    ['bi bi-cpu', 'bi bi-cpu'],
    ['bi-cpu', 'bi bi-cpu'],
    ['cpu', 'bi bi-cpu'],
    [' geo-alt ', 'bi bi-geo-alt'],
    ['', 'bi bi-check-circle-fill'],
    [null, 'bi bi-check-circle-fill'],
  ])('reads %p as %p', (icon, expected) => {
    expect(highlightIconClass(icon)).toBe(expected);
  });
});
