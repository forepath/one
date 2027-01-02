import { buildPath, childFromTaskUrl, decodeJobName, jobPath, parseBuildId, queueIdOf } from './jenkins-path.utils';

describe('jenkins-path.utils', () => {
  it('encodes each part of a job name', () => {
    expect(jobPath('team/my app')).toBe('/job/team/job/my%20app');
    expect(buildPath('/job/web', 'feature%2Fx', 3)).toBe('/job/web/job/feature%252Fx/3');
    expect(buildPath('/job/web', null, 3)).toBe('/job/web/3');
    expect(() => jobPath('')).toThrow('Jenkins job name is invalid');
    expect(() => jobPath('a/../b')).toThrow('Jenkins job name is invalid');
  });

  it('tells queue items and builds apart', () => {
    expect(queueIdOf('queue:42')).toBe('42');
    expect(queueIdOf('42')).toBeNull();
    expect(() => queueIdOf('queue:x')).toThrow('Run id is invalid');
    expect(parseBuildId('5')).toEqual({ child: null, number: 5 });
    expect(parseBuildId('feature%2Fx/5')).toEqual({ child: 'feature%2Fx', number: 5 });

    for (const id of ['5;rm', '/5', 'a/b/5']) expect(() => parseBuildId(id)).toThrow('Run id is invalid');
  });

  it('finds the branch job behind a queue item', () => {
    expect(childFromTaskUrl('team/web', 'https://ci.example.com/job/team/job/web/job/feature%252Fx/')).toBe(
      'feature%2Fx',
    );
    expect(childFromTaskUrl('team/web', 'https://ci.example.com/job/team/job/web/')).toBeNull();
    expect(childFromTaskUrl('team/web', undefined)).toBeNull();
    expect(childFromTaskUrl('team/web', 'no url')).toBeNull();
  });

  it('keeps names that are not encoded', () => {
    expect(decodeJobName('a%2Fb')).toBe('a/b');
    expect(decodeJobName('100%')).toBe('100%');
  });
});
