import { inkBounds, removeScanBackground } from './signature-image.utils';

function image(width: number, height: number, ink: Array<[number, number]>, rgb = [0, 0, 0]): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);

  for (let i = 0; i < width * height; i += 1) {
    data.set([255, 255, 255, 255], i * 4);
  }

  for (const [x, y] of ink) {
    data.set([...rgb, 255], (y * width + x) * 4);
  }

  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('signature image utils', () => {
  it('makes paper transparent and keeps ink', () => {
    const cleaned = removeScanBackground(image(4, 2, [[1, 1]]));

    expect(cleaned.data[3]).toBe(0);
    expect(cleaned.data[(1 * 4 + 1) * 4 + 3]).toBeGreaterThan(200);
  });

  it('finds the ink bounds of a cleaned image', () => {
    const cleaned = removeScanBackground(
      image(10, 6, [
        [2, 1],
        [7, 4],
      ]),
    );

    expect(inkBounds(cleaned)).toEqual({ x: 2, y: 1, w: 6, h: 4 });
    expect(inkBounds(removeScanBackground(image(3, 3, [])))).toBeNull();
  });

  it('treats light grey as paper', () => {
    const cleaned = removeScanBackground(image(2, 1, [[0, 0]], [230, 230, 230]));

    expect(inkBounds(cleaned)).toBeNull();
  });
});
