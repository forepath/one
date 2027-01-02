import { readError, resolveImage, toOsImage } from './linode.utils';

describe('readError', () => {
  it('joins all reasons with their fields', () => {
    expect(readError({ errors: [{ field: 'type', reason: 'unknown' }, { reason: 'try again' }] })).toEqual({
      message: 'type: unknown; try again',
    });
  });

  it.each([undefined, '', {}])('knows no reason in %j', (body) => {
    expect(readError(body)).toEqual({ message: '' });
  });
});

describe('toOsImage', () => {
  const image = { id: 'linode/almalinux9', label: 'AlmaLinux 9', deprecated: false, capabilities: ['cloud-init'] };

  it('maps the name to distribution and version', () => {
    expect(toOsImage(image)).toEqual({
      distribution: 'alma',
      version: '9',
      ref: 'almalinux9',
      label: 'AlmaLinux 9',
      architectures: ['x86'],
    });
  });

  it.each([
    { id: 'private/almalinux9' },
    { id: 'linode/debian13-kube-v1.37.1' },
    { id: 'linode/arch' },
    { deprecated: true },
    { capabilities: undefined },
  ])('leaves %j out', (extra) => {
    expect(toOsImage({ ...image, ...extra })).toBeNull();
  });
});

describe('resolveImage', () => {
  it.each([
    ['ubuntu-24.04', 'linode/ubuntu24.04'],
    ['alma-9', 'linode/almalinux9'],
    ['centos-stream-9', 'linode/centos-stream9'],
    ['debian13', 'linode/debian13'],
  ])('resolves %s', (image, expected) => {
    expect(resolveImage(image)).toBe(expected);
  });

  it.each(['', 'windows-11', 'ubuntu-', 'ubuntu-24.04/../x', 'linode/ubuntu24.04'])('refuses "%s"', (image) => {
    expect(() => resolveImage(image)).toThrow('Invalid image');
  });
});
