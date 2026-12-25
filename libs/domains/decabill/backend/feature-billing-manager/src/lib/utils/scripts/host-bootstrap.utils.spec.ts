import { spawnSync } from 'child_process';

import { load } from 'js-yaml';

import {
  buildAgentControllerProvisioningScript,
  buildAgentControllerScriptFromRequest,
} from '../../contributors/agenstra-controller/agent-controller.utils';
import {
  buildAgentManagerProvisioningScript,
  buildAgentManagerScriptFromRequest,
} from '../../contributors/agenstra-manager/agent-manager.utils';
import { DOCKER_ENSURE_SCRIPT } from '../../contributors/container-manager/utils/container-manager-docker.utils';
import {
  buildDecabillBillingProvisioningScript,
  buildDecabillBillingScriptFromRequest,
} from '../../contributors/decabill-billing/decabill-billing.utils';

import { buildBareServerProvisioningScript, buildBareServerScriptFromRequest } from './bare-server.utils';
import {
  DOCKER_CE_EL_REPO_URL,
  buildHostCertbotRenewalScript,
  buildHostDockerInstallScript,
  buildHostFirewallOpenScript,
  buildHostPackageManagerScript,
  buildHostSshAccessScript,
  buildHostStackBaseScript,
} from './host-bootstrap.utils';

const PUBLIC_KEY = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExample decabill';

function decode(base64: string): string {
  return Buffer.from(base64, 'base64').toString('utf-8');
}

function bashSyntaxError(script: string): string | null {
  const result = spawnSync('bash', ['-n'], { input: script, encoding: 'utf-8' });

  if (result.error) {
    // bash is missing on the test host: nothing to check.
    return null;
  }

  return result.status === 0 ? null : result.stderr;
}

describe('host-bootstrap.utils', () => {
  it('detects apt and dnf images and fails closed on others', () => {
    const script = buildHostPackageManagerScript();

    expect(script).toContain('if command -v apt-get &> /dev/null; then');
    expect(script).toContain('HOST_PKG=apt; export DEBIAN_FRONTEND=noninteractive');
    expect(script).toContain('elif command -v dnf &> /dev/null; then');
    expect(script).toContain('HOST_PKG=dnf');
    expect(script).toMatch(/log "ERROR: unsupported base image .*"; exit 1/);
    expect(script).toContain('apt-get -o DPkg::Lock::Timeout=300 -y -qq');
    expect(script).toContain('dnf -y -q install "$@"');
  });

  it('configures SSH for both families: sftp path, service name, SELinux labels, quoted key', () => {
    const script = buildHostSshAccessScript({
      publicKey: "ssh-ed25519 AAAA'$(touch /tmp/pwned)",
      permitRootLogin: 'prohibit-password',
      x11Forwarding: false,
    });

    expect(script).toContain('[ -x /usr/libexec/openssh/sftp-server ] && SFTP=/usr/libexec/openssh/sftp-server');
    expect(script).toContain('restorecon -R /root/.ssh /etc/ssh');
    expect(script).toContain('systemctl restart ssh 2> /dev/null || systemctl restart sshd');
    expect(script).toContain('PermitRootLogin prohibit-password');
    expect(script).toContain('X11Forwarding no');
    // The key is single-quoted: no command substitution.
    expect(script).toContain(`printf '%s\\n' 'ssh-ed25519 AAAA'\\''$(touch /tmp/pwned)' > /root/.ssh/authorized_keys`);
    expect(script.indexOf('sshd -t')).toBeLessThan(script.indexOf('systemctl restart ssh'));
    expect(script).not.toContain('chage');
  });

  it('installs Docker with the convenience script on apt and the Docker CE repository on dnf', () => {
    const script = buildHostDockerInstallScript();

    expect(script).toContain('curl -fsSL https://get.docker.com | sh');
    expect(script).toContain(DOCKER_CE_EL_REPO_URL);
    expect(script).toContain('dnf -y -q install docker-ce docker-ce-cli containerd.io docker-compose-plugin');
    expect(script).toContain('systemctl enable --now docker');
  });

  it('opens only valid ports in firewalld', () => {
    expect(buildHostFirewallOpenScript([80, 443, 0, 70000, 1.5])).toContain(
      'firewall-cmd -q --permanent --add-port=80/tcp --add-port=443/tcp',
    );
    expect(buildHostFirewallOpenScript([80, 443])).toContain('ufw allow 80/tcp && ufw allow 443/tcp');
    expect(buildHostFirewallOpenScript([0])).toBe('');
  });

  it('renews certificates with a systemd timer and a quoted deploy hook', () => {
    const script = buildHostCertbotRenewalScript({
      unitName: 'Agent Manager_certbot',
      deployHook: 'docker exec x nginx -s reload',
    });

    expect(script).toContain('RENEW=/usr/local/bin/agent-manager-certbot.sh');
    expect(script).toContain('systemctl daemon-reload && systemctl enable --now agent-manager-certbot.timer');
    expect(script).toContain('OnCalendar=*-*-* 00,12:00:00');
    expect(script).not.toContain('/etc/crontab');
  });

  it('produces valid bash for every built-in script', () => {
    const scripts: Record<string, string> = {
      stackBase: `log() { :; }\n${buildHostStackBaseScript({ publicKey: PUBLIC_KEY })}`,
      controller: decode(
        buildAgentControllerProvisioningScript(
          buildAgentControllerScriptFromRequest({ authenticationMethod: 'users' }, 'host', 'example.com'),
        ),
      ),
      manager: decode(
        buildAgentManagerProvisioningScript(
          buildAgentManagerScriptFromRequest({ authenticationMethod: 'api-key' }, 'host', 'example.com'),
        ),
      ),
      billing: decode(
        buildDecabillBillingProvisioningScript(
          buildDecabillBillingScriptFromRequest({ authenticationMethod: 'users' }, 'host', 'example.com'),
        ),
      ),
      bare: decode(buildBareServerProvisioningScript(buildBareServerScriptFromRequest({ sshPublicKey: PUBLIC_KEY }))),
      dockerEnsure: DOCKER_ENSURE_SCRIPT,
    };

    for (const [name, script] of Object.entries(scripts)) {
      expect({ name, error: bashSyntaxError(script) }).toEqual({ name, error: null });
    }
  });

  it('uses no apt-only commands outside the apt branches of the stacks', () => {
    const controller = decode(
      buildAgentControllerProvisioningScript(
        buildAgentControllerScriptFromRequest({ authenticationMethod: 'users' }, 'host', 'example.com'),
      ),
    );

    expect(controller).not.toMatch(/^apt-get /m);
    expect(controller).not.toContain('service ssh restart');
    expect(controller).toContain('Subsystem sftp __SFTP__');
    expect(controller).toContain('python3-devel augeas-libs');
  });

  it('gives worker and scheduler a process healthcheck and keeps the image check for the API', () => {
    const stacks = {
      'agent-controller': decode(
        buildAgentControllerProvisioningScript(
          buildAgentControllerScriptFromRequest({ authenticationMethod: 'users' }, 'host', 'example.com'),
        ),
      ),
      'decabill-billing': decode(
        buildDecabillBillingProvisioningScript(
          buildDecabillBillingScriptFromRequest({ authenticationMethod: 'users' }, 'host', 'example.com'),
        ),
      ),
    };

    for (const [prefix, script] of Object.entries(stacks)) {
      const compose = /cat > \S+\/docker-compose\.yaml <<'([A-Za-z0-9_]+)'\n([\s\S]*?)\n\1\n/.exec(script)?.[2] ?? '';
      const services = Object.values(
        (load(compose) as { services: Record<string, { container_name: string; healthcheck?: { test: string[] } }> })
          .services,
      );
      const byName = (name: string) => services.find((service) => service.container_name === `${prefix}-${name}`);

      expect(byName('worker')?.healthcheck?.test).toEqual(['CMD-SHELL', 'kill -0 1']);
      expect(byName('scheduler')?.healthcheck?.test).toEqual(['CMD-SHELL', 'kill -0 1']);
      expect(byName('api')?.healthcheck).toBeUndefined();
    }
  });
});
