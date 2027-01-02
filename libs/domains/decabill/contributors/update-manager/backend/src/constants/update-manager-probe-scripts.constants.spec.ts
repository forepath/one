import { bashSyntaxError } from '../testing/update-manager-scripts.testing';

import {
  BREW_DETECT_SCRIPT,
  BREW_RUN_FUNCTION,
  UPDATE_MANAGER_HISTORY_SCRIPT,
  UPDATE_MANAGER_OVERVIEW_SCRIPT,
} from './update-manager-probe-scripts.constants';

describe('scripts that read the state of a server', () => {
  it('builds syntactically valid probe and history scripts', () => {
    expect(bashSyntaxError(UPDATE_MANAGER_OVERVIEW_SCRIPT)).toBeNull();
    expect(bashSyntaxError(UPDATE_MANAGER_HISTORY_SCRIPT)).toBeNull();
    expect(UPDATE_MANAGER_OVERVIEW_SCRIPT).toContain('@@end');
    // Read-only: package lists come from the local caches.
    expect(UPDATE_MANAGER_OVERVIEW_SCRIPT).toContain(
      "dnf -q -C repoquery --upgrades --latest-limit 1 --qf '%{name}.%{arch} %{evr} %{repoid}'",
    );
    expect(UPDATE_MANAGER_OVERVIEW_SCRIPT).not.toMatch(/apt-get (update|upgrade|install)/);
  });

  it('runs Homebrew as the prefix owner without root descriptors and with a clean environment', () => {
    expect(BREW_RUN_FUNCTION).toContain('runuser -u "$BREW_OWNER" -- env -i ');
    expect(BREW_RUN_FUNCTION).toContain('9>&- < /dev/null 2>&1 | cat');
    expect(BREW_DETECT_SCRIPT).toContain('[ "$P" = /home/linuxbrew/.linuxbrew ] || [ "$P" = "/home/$O/.linuxbrew" ]');
    expect(bashSyntaxError(`${BREW_DETECT_SCRIPT}\n${BREW_RUN_FUNCTION}`)).toBeNull();
  });
});
