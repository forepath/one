import { volumeConstraint, volumeDirectory, volumeDockerName, volumeNodeLabel } from './volume-names.utils';

const ID = '11111111-2222-4333-8444-555555555555';

describe('volume-names.utils', () => {
  it('builds every name from the id of a volume', () => {
    expect(volumeDirectory(ID)).toBe(`/var/lib/decabill/volumes/${ID}`);
    expect(volumeDockerName(ID)).toBe('dcb_11111111222243338444555555555555');
    expect(volumeConstraint(ID)).toBe(`node.labels.${volumeNodeLabel(ID)}==1`);
    expect(volumeNodeLabel(ID).endsWith(ID)).toBe(true);
  });
});
