import { ownerFromLabels, projectOwnersOf } from './docker-owners.utils';

const container = (project: string, labels: Record<string, string>) => ({
  Config: { Labels: { 'com.docker.compose.project': project, ...labels } },
});
const of = (ref: string) => ({ 'io.decabill.owner': 'application-store', 'io.decabill.owner-ref': ref });

describe('docker-owners.utils', () => {
  it('names the add-on of a label and ignores everything that is none', () => {
    expect(ownerFromLabels(of('inst-1'), () => 'Application Store')).toEqual({
      module: 'application-store',
      label: 'Application Store',
    });
    expect(ownerFromLabels({ 'io.decabill.owner': 'Not A Key' })).toBeNull();
    expect(ownerFromLabels({})).toBeNull();
  });

  it('leaves out projects with a container that belongs to nobody', () => {
    const raw = `@@inspect\n${JSON.stringify([
      container('shop', of('inst-1')),
      container('mixed', of('inst-2')),
      container('mixed', {}),
      { Config: {} },
    ])}\n`;

    expect(projectOwnersOf(raw)).toEqual(new Map([['shop', [{ module: 'application-store', ref: 'inst-1' }]]]));
  });
});
