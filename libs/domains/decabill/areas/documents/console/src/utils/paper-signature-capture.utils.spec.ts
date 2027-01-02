import { clampCropBox, cropBoxAround } from './paper-signature-capture.utils';

describe('crop boxes of a scan', () => {
  it('leaves a margin around the field and stays on the page', () => {
    const box = cropBoxAround({ page: 2, x: 0, y: 0.5, w: 0.9, h: 0.1 });

    expect(box).toMatchObject({ page: 2, x: 0, w: 1 });
    expect(box.y).toBeCloseTo(0.465);
    expect(box.h).toBeCloseTo(0.17);
    expect(cropBoxAround(undefined, 3)).toMatchObject({ page: 3 });
  });

  it('keeps a moved box on the page and big enough to grab', () => {
    expect(clampCropBox({ page: 1, x: 0.9, y: -1, w: 0.5, h: 0 })).toEqual({ page: 1, x: 0.5, y: 0, w: 0.5, h: 0.02 });
  });
});
