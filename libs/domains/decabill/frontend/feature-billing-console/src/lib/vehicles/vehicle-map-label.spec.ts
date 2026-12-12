import { markerLabelElement } from './vehicle-map/vehicle-map.component';

describe('markerLabelElement', () => {
  it('renders marker labels (user addresses) as text, never as HTML', () => {
    const payload = '<img src=x onerror="window.__xss = true">Depot & Co';
    const element = markerLabelElement(payload);

    expect(element.textContent).toBe(payload);
    expect(element.querySelector('img')).toBeNull();
    expect(element.innerHTML).toContain('&lt;img');
  });
});
