import { buildUploadLimits, clampOffset, clampPageLimit } from './limits';

describe('clampPageLimit', () => {
  const options = { defaultLimit: 20, max: 100 };

  it('falls back to the default for missing or invalid values', () => {
    expect(clampPageLimit(undefined, options)).toBe(20);
    expect(clampPageLimit('abc', options)).toBe(20);
    expect(clampPageLimit(Number.NaN, options)).toBe(20);
    expect(clampPageLimit(Number.POSITIVE_INFINITY, options)).toBe(20);
    expect(clampPageLimit({}, options)).toBe(20);
  });

  it('clamps to [1, max]', () => {
    expect(clampPageLimit(0, options)).toBe(1);
    expect(clampPageLimit(-5, options)).toBe(1);
    expect(clampPageLimit(1_000_000, options)).toBe(100);
    expect(clampPageLimit('50', options)).toBe(50);
    expect(clampPageLimit(12.9, options)).toBe(12);
  });

  it('never returns a default above max', () => {
    expect(clampPageLimit(undefined, { defaultLimit: 500, max: 100 })).toBe(100);
  });
});

describe('clampOffset', () => {
  it('clamps to >= 0 and the optional max', () => {
    expect(clampOffset(undefined)).toBe(0);
    expect(clampOffset('x')).toBe(0);
    expect(clampOffset(-1)).toBe(0);
    expect(clampOffset('30')).toBe(30);
    expect(clampOffset(5000, 1000)).toBe(1000);
  });
});

describe('buildUploadLimits', () => {
  it('builds single-file multer limits', () => {
    expect(buildUploadLimits(1024)).toEqual({ fileSize: 1024, files: 1, fields: 20, fieldSize: 65_536, parts: 21 });
  });

  it('accepts custom file and field counts', () => {
    expect(buildUploadLimits(10, { files: 3, fields: 2 })).toMatchObject({ files: 3, fields: 2, parts: 5 });
  });
});
