import { serializeEnvironmentFile } from './agent-environment-file.utils';
import { buildFlatTar, buildSingleFileTar, extractFirstFileFromTar } from './flat-tar.utils';

function paxEntry(content: string): Buffer {
  const header = Buffer.alloc(512, 0);
  const body = Buffer.from(content, 'utf-8');

  header.write('PaxHeaders/environment', 0);
  header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
  header.write('x', 156);

  const padding = (512 - (body.length % 512)) % 512;

  return Buffer.concat([header, body, Buffer.alloc(padding, 0)]);
}

describe('flat archives', () => {
  describe('tar helpers', () => {
    it('builds a valid ustar archive that round-trips', () => {
      const content = serializeEnvironmentFile({ A: '1', B: 'two words' });
      const archive = buildSingleFileTar('environment', content);

      expect(archive.length % 512).toBe(0);
      expect(archive.subarray(0, 11).toString('ascii')).toBe('environment');
      expect(archive.subarray(257, 262).toString('ascii')).toBe('ustar');
      expect(archive.subarray(100, 107).toString('ascii')).toBe('0000600');
      expect(extractFirstFileFromTar(archive)).toEqual(content);
    });

    it('writes a correct header checksum', () => {
      const archive = buildSingleFileTar('environment', Buffer.from('A=1\0'));
      const header = Buffer.from(archive.subarray(0, 512));
      const stored = parseInt(header.subarray(148, 154).toString('ascii'), 8);

      header.fill(' ', 148, 156);

      expect(stored).toBe(header.reduce((sum, byte) => sum + byte, 0));
    });

    it('handles empty files and block-aligned content', () => {
      expect(extractFirstFileFromTar(buildSingleFileTar('environment', Buffer.alloc(0)))).toEqual(Buffer.alloc(0));
      const aligned = Buffer.alloc(512, 0x41);

      expect(extractFirstFileFromTar(buildSingleFileTar('environment', aligned))).toEqual(aligned);
    });

    it('skips PAX meta entries', () => {
      const file = buildSingleFileTar('environment', Buffer.from('A=1\0'));
      const archive = Buffer.concat([paxEntry('30 mtime=1700000000.123456789\n'), file]);

      expect(extractFirstFileFromTar(archive).toString('utf-8')).toBe('A=1\0');
    });

    it('rejects invalid entry names', () => {
      expect(() => buildSingleFileTar('../environment', Buffer.alloc(0))).toThrow('Invalid tar entry name');
      expect(() => buildSingleFileTar('', Buffer.alloc(0))).toThrow('Invalid tar entry name');
    });

    it('rejects oversized, truncated and empty archives', () => {
      const archive = buildSingleFileTar('environment', Buffer.alloc(100, 0x41));

      expect(() => extractFirstFileFromTar(archive, 10)).toThrow('exceeds 10 bytes');
      expect(() => extractFirstFileFromTar(archive.subarray(0, 520))).toThrow('Truncated tar archive');
      expect(() => extractFirstFileFromTar(Buffer.alloc(1024, 0))).toThrow('does not contain a regular file');
    });

    it('rejects non-octal size fields', () => {
      const archive = buildSingleFileTar('environment', Buffer.from('A=1\0'));

      archive.write('zzzzzzzzzzz', 124, 'ascii');

      expect(() => extractFirstFileFromTar(archive)).toThrow('Unsupported tar header encoding');
    });
  });
  describe('buildFlatTar', () => {
    it('packs multiple files in order with their modes', () => {
      const archive = buildFlatTar([
        { name: 'a.conf', content: Buffer.from('first'), mode: 0o640 },
        { name: 'b.txt', content: Buffer.from('second') },
      ]);

      expect(extractFirstFileFromTar(archive).toString()).toBe('first');
      expect(archive.subarray(100, 107).toString('ascii')).toBe('0000640');
      // Second header follows the 512-byte aligned first entry.
      expect(archive.subarray(1024, 1029).toString('ascii')).toBe('b.txt');
      expect(archive.subarray(1024 + 512, 1024 + 518).toString('utf-8')).toBe('second');
      expect(archive.length % 512).toBe(0);
    });

    it('rejects nested or special entry names', () => {
      expect(() => buildFlatTar([{ name: 'dir/file', content: Buffer.alloc(0) }])).toThrow('Invalid tar entry name');
      expect(() => buildFlatTar([{ name: '..', content: Buffer.alloc(0) }])).toThrow('Invalid tar entry name');
    });
  });
});
