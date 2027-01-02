import {
  buildHostDockerInstallScript,
  buildHostFirewallOpenScript,
  buildHostPackageManagerScript,
  buildHostSshAccessScript,
  formatEnvLines,
  quoteComposeValue,
} from '@forepath/decabill/backend/util-contributor-host';

import { ScriptEntity } from '../../entities/script.entity';

import {
  DEFAULT_COMPOSE_TEMPLATE,
  interpolateScriptTemplate,
  type ScriptTemplateContext,
} from './template-interpolation.utils';
import { quoteShellLiteral, validateScriptWorkDir } from './work-dir.utils';

export interface CustomConfigurationProvisioningConfig {
  ssh: {
    publicKey: string;
  };
  host: {
    hostname: string;
    fqdn: string;
  };
  app: {
    dockerImage: string;
    containerPort: number;
    hostPort: number;
    workDir: string;
    environment: Record<string, string>;
  };
}

export function buildCustomConfigurationScriptFromRequest(
  template: ScriptEntity,
  resolvedEnv: Record<string, string>,
  effectiveConfig: Record<string, unknown>,
  hostname: string,
  baseDomain = 'spirde.com',
): CustomConfigurationProvisioningConfig {
  return {
    ssh: {
      publicKey: (effectiveConfig.sshPublicKey as string) ?? '',
    },
    host: {
      hostname,
      fqdn: `${hostname}.${baseDomain}`,
    },
    app: {
      dockerImage: template.dockerImage?.trim() ?? '',
      containerPort: template.containerPort ?? 8080,
      hostPort: template.hostPort ?? 80,
      workDir: validateScriptWorkDir(template.workDir),
      environment: resolvedEnv,
    },
  };
}

function buildTemplateContext(
  template: ScriptEntity,
  config: CustomConfigurationProvisioningConfig,
): ScriptTemplateContext {
  return {
    hostname: config.host.hostname,
    fqdn: config.host.fqdn,
    workDir: config.app.workDir,
    sshPublicKey: config.ssh.publicKey,
    dockerImage: config.app.dockerImage,
    containerPort: config.app.containerPort,
    hostPort: config.app.hostPort,
    environment: config.app.environment,
  };
}

function buildDockerCompose(config: CustomConfigurationProvisioningConfig): string {
  const envLines = Object.entries(config.app.environment).map(([key, value]) => `${key}: ${value}`);
  const formattedEnv = formatEnvLines(envLines);

  return `services:
  app:
    image: ${quoteComposeValue(config.app.dockerImage)}
    container_name: custom-app
    restart: unless-stopped
    ports:
      - "${config.app.hostPort}:${config.app.containerPort}"
${formattedEnv ? `    environment:\n${formattedEnv}` : '    environment: {}'}
`;
}

function resolveDockerComposeYaml(template: ScriptEntity, config: CustomConfigurationProvisioningConfig): string {
  const mode = template.provisioningMode ?? 'simple';
  const allowedEnvKeys = (template.environmentVariables ?? []).map((variable) => variable.key);
  const context = buildTemplateContext(template, config);

  if (mode === 'compose-template') {
    const composeTemplate = template.dockerComposeTemplate?.trim() || DEFAULT_COMPOSE_TEMPLATE;

    return interpolateScriptTemplate(composeTemplate, context, allowedEnvKeys, 'yaml');
  }

  return buildDockerCompose(config);
}

function buildBootstrapUserDataScript(config: CustomConfigurationProvisioningConfig, dockerCompose: string): string {
  const workDir = quoteShellLiteral(config.app.workDir);

  return `#!/bin/bash
set -euo pipefail

log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $*" | tee -a /var/log/custom-app-provisioning.log
}

log "Starting custom configuration provisioning script (cloud-init user-data)"

for i in {1..10}; do
    if ping -c 1 -W 2 8.8.8.8 > /dev/null 2>&1; then
        log "Network is ready"
        break
    fi
    if [ $i -eq 10 ]; then
        log "WARNING: Network connectivity check failed, continuing anyway"
    fi
    sleep 1
done

${buildHostPackageManagerScript()}

log "Updating system packages..."
pkg_update
pkg_upgrade

${buildHostSshAccessScript({
  publicKey: config.ssh?.publicKey ?? '',
  permitRootLogin: 'yes',
  x11Forwarding: true,
  extraConfigLines: ['Port 22', 'ListenAddress 0.0.0.0'],
})}
${buildHostDockerInstallScript()}

${buildHostFirewallOpenScript([config.app.hostPort])}

log "Creating application directory..."
mkdir -p ${workDir}

log "Creating docker-compose.yaml file..."
cat > ${workDir}/docker-compose.yaml <<'EOF'
${dockerCompose}
EOF

log "Starting application container..."
cd ${workDir}
docker compose up -d || {
    log "ERROR: Failed to start application container"
    docker compose logs || true
    exit 1
}

log "Custom configuration provisioning completed successfully at $(date)"
`;
}

export function buildCustomConfigurationProvisioningScript(
  template: ScriptEntity,
  config: CustomConfigurationProvisioningConfig,
): string {
  const mode = template.provisioningMode ?? 'simple';

  if (mode === 'user-data-template') {
    const allowedEnvKeys = (template.environmentVariables ?? []).map((variable) => variable.key);
    const context = buildTemplateContext(template, config);
    const userDataTemplate = template.userDataTemplate?.trim();

    if (!userDataTemplate) {
      throw new Error('User data template is required for user-data-template provisioning mode');
    }

    const script = interpolateScriptTemplate(userDataTemplate, context, allowedEnvKeys, 'shell');

    return Buffer.from(script).toString('base64');
  }

  const dockerCompose = resolveDockerComposeYaml(template, config);
  const script = buildBootstrapUserDataScript(config, dockerCompose);

  return Buffer.from(script).toString('base64');
}
