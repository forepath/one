import { swarmVolumeCopyScript, swarmVolumeSearchScript } from './volume-copy-scripts.utils';
import {
  swarmServiceSpecScript,
  swarmVolumeAcceptScript,
  swarmVolumeCreateScript,
  swarmVolumeHoldScript,
  swarmVolumeLabelsScript,
} from './volume-scripts.utils';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const EVIL = `x'; touch /tmp/pwned; $(reboot) "`;
const meta = { id: ID, stack: 'shop', services: ['db', EVIL], volume: EVIL };

describe('volume-script-values.utils', () => {
  it('refuses ids, sources and paths that are not its own', () => {
    expect(() => swarmVolumeHoldScript('../etc')).toThrow('Invalid volume id');
    expect(() => swarmVolumeCopyScript(ID, 'docker:a;b')).toThrow('Invalid source');
    expect(() => swarmVolumeCopyScript(ID, 'folder:../x')).toThrow('Invalid source');
    expect(() => swarmVolumeCopyScript(ID, 'path')).toThrow('Invalid source');
    expect(() => swarmVolumeCreateScript({ meta, kind: 'bind', path: 'srv', shared: false })).toThrow('Invalid path');
    expect(() => swarmVolumeAcceptScript(meta, -1)).toThrow('Invalid count');
    expect(() => swarmVolumeLabelsScript('node;reboot', [ID], [])).toThrow();
    expect(() => swarmServiceSpecScript('svc;reboot')).toThrow();
    // A name Docker cannot know is not asked for.
    expect(
      swarmVolumeSearchScript([{ name: 'a b', path: null, stack: 's', volume: 'v', users: [] }], []),
    ).not.toContain('a b');
  });
});
