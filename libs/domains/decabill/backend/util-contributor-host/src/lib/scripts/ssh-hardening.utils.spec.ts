import { SSHD_HARDENING_DROP_IN_PATH } from './constants/ssh-hardening.constants';
import { buildSshdHardeningScript } from './ssh-hardening.utils';

describe('buildSshdHardeningScript', () => {
  it('allows keys only, in the file that sshd reads first', () => {
    const script = buildSshdHardeningScript();

    expect(SSHD_HARDENING_DROP_IN_PATH).toMatch(/sshd_config\.d\/00-/);
    expect(script).toContain(`cat > ${SSHD_HARDENING_DROP_IN_PATH}`);
    expect(script).toContain('PasswordAuthentication no');
    expect(script).toContain('KbdInteractiveAuthentication no');
    expect(script).toContain('PermitRootLogin prohibit-password');
    expect(script).toContain('sshd -t');
  });
});
