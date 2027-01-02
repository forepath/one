import {
  INTERCONNECT_CONF_FILE,
  INTERCONNECT_POLICY_FILE,
  INTERCONNECT_FRR_FILE,
} from '../../constants/host/interconnect-host.constants';
import { INTERCONNECT_APPLY_COMMAND } from '../../constants/host/interconnect-scripts.constants';
import { state, frr, PEER_ID } from '../../testing/interconnect-host-states.testing';

import { buildInterconnectChangeFiles, buildInterconnectTeardownFiles } from './interconnect-change-files.utils';
import { interconnectPskFile, interconnectBgpPasswordFile } from './interconnect-secret-files.utils';

const PSK = 'HIgo9xNzJMWLKASShiTqIybxZ0U3wGLiUeJ1PKf8ykw=';

describe('interconnect-change-files.utils', () => {
  describe('change files', () => {
    it('writes conf, policy, FRR template and transit secrets', () => {
      const files = buildInterconnectChangeFiles(
        { ...state, frr },
        {
          psks: { 'dic-0a1b2c3d': PSK, 'dic-4e5f6a7b': PSK },
          bgpPasswords: { [PEER_ID]: 's3cret' },
        },
      );

      expect(files.map((file) => file.path)).toEqual([
        INTERCONNECT_CONF_FILE,
        INTERCONNECT_POLICY_FILE,
        INTERCONNECT_FRR_FILE,
        interconnectPskFile('dic-0a1b2c3d'),
        interconnectBgpPasswordFile(PEER_ID),
      ]);
      expect(files.every((file) => file.mode === '600')).toBe(true);
      expect(files[3].content).toBe(`${PSK}\n`);
      expect(INTERCONNECT_APPLY_COMMAND).toBe('/usr/local/sbin/decabill-interconnect-apply');
    });

    it('rejects invalid secrets and removes everything on teardown', () => {
      expect(() => buildInterconnectChangeFiles(state, { psks: { 'dic-0a1b2c3d': 'nope' } })).toThrow();
      expect(() => buildInterconnectChangeFiles(state, { bgpPasswords: { [PEER_ID]: 'a b' } })).toThrow();
      expect(() => buildInterconnectChangeFiles(state, { bgpPasswords: { x: 'ok' } })).toThrow();
      expect(() => interconnectPskFile('../../etc/shadow')).toThrow();

      const teardown = buildInterconnectTeardownFiles();

      expect(teardown.map((file) => [file.path, file.content === null])).toEqual([
        [INTERCONNECT_CONF_FILE, false],
        [INTERCONNECT_POLICY_FILE, true],
        [INTERCONNECT_FRR_FILE, true],
      ]);
    });
  });
});
