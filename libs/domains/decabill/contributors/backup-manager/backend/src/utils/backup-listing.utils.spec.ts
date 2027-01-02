import { parseBackupListing } from './backup-listing.utils';

describe('listing of a folder', () => {
  it('lists direct children, folders first', () => {
    const node = (path: string, type: string) =>
      JSON.stringify({ struct_type: 'node', path, type, size: 5, mtime: '2026-12-28T00:00:00Z' });
    const stdout = [
      '{"struct_type":"snapshot"}',
      node('/srv', 'dir'),
      node('/srv/b', 'file'),
      node('/srv/a', 'dir'),
      node('/srv/a/c', 'file'),
    ].join('\n');

    expect(parseBackupListing(stdout, '/srv', 10).entries.map((entry) => entry.name)).toEqual(['a', 'b']);
    expect(parseBackupListing(stdout, '/srv', 1).truncated).toBe(true);
  });
});
