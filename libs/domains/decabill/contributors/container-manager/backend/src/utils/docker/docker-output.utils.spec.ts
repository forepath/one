import { parseByteSize } from './docker-output.utils';

describe('docker-output.utils', () => {
  it('parses Docker byte sizes', () => {
    expect(parseByteSize('1.5GiB')).toBe(1.5 * 1024 ** 3);
    expect(parseByteSize('512kB')).toBe(512_000);
    expect(parseByteSize('n/a')).toBeNull();
  });
});
