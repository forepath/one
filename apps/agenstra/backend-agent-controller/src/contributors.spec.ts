import { checkControllerRegistrations } from '@forepath/agenstra/backend/feature-agent-controller';
import { type DeploymentPipelineProvider, deploymentPipeline } from '@forepath/agenstra/backend/util-contributor-host';
import { cloudProvider, type CloudProvider } from '@forepath/shared/backend/util-cloud-providers';
import { getMetadataArgsStorage } from 'typeorm';

import { CONTRIBUTORS } from './contributors';

describe('CONTRIBUTORS', () => {
  const set = checkControllerRegistrations(CONTRIBUTORS);

  it('fit together', () => {
    expect(set.leftOut).toEqual([]);
    expect(set.contributors.map(({ key }) => key)).toEqual(CONTRIBUTORS.map(({ key }) => key));
  });

  it('keep the names of their settings, which are stored at customers', () => {
    expect(
      set.settings.map(
        ({ key, type, category, maxLength }) => `${category} ${key} ${type}${maxLength ? ` up to ${maxLength}` : ''}`,
      ),
    ).toEqual([
      'provisioning HETZNER_API_TOKEN secret',
      'provisioning DIGITALOCEAN_API_TOKEN secret',
      'provisioning VULTR_API_KEY secret',
      'provisioning LINODE_API_TOKEN secret',
      'provisioning AWS_PROVISIONING_ACCESS_KEY_ID secret',
      'provisioning AWS_PROVISIONING_SECRET_ACCESS_KEY secret',
      'provisioning AZURE_PROVISIONING_TENANT_ID string up to 64',
      'provisioning AZURE_PROVISIONING_CLIENT_ID string up to 64',
      'provisioning AZURE_PROVISIONING_CLIENT_SECRET secret',
      'provisioning AZURE_PROVISIONING_SUBSCRIPTION_ID string up to 64',
      'provisioning DATAFOREST_API_TOKEN secret',
      'provisioning DATAFOREST_PROJECT_ID string up to 64',
      'context_import ATLASSIAN_IMPORT_DISABLED boolean',
      'opencode OPENCODE_PROVIDERS_MODELS_DEV_URL url',
      'opencode OPENCODE_MCP_REGISTRY_BASE_URL url',
      'opencode OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS duration',
      'opencode OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS duration',
      'opencode OPENCODE_CONFIG_SYNC_INTERVAL_MS duration',
      'opencode OPENCODE_CONFIG_SYNC_BATCH_SIZE integer',
      'opencode OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS duration',
      'opencode OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE integer',
    ]);
  });

  it('keep the names of the pipelines, which are stored with the connections', () => {
    const pipelines = CONTRIBUTORS.flatMap(({ contributes = [] }) => contributes).filter(
      ({ type }) => type === deploymentPipeline.id,
    );

    expect(pipelines.map(({ value }) => (value as DeploymentPipelineProvider).provider)).toEqual([
      'github',
      'gitlab',
      'jenkins',
    ]);
  });

  it('keep the names of their tables and jobs', () => {
    const tables = getMetadataArgsStorage().tables.filter(({ target }) => (set.entities as unknown[]).includes(target));

    expect(tables.map(({ name }) => name).sort()).toEqual([
      'client_opencode_config',
      'global_opencode_config',
      'mcp_oauth_pending_flows',
      'opencode_config_sync_targets',
      'opencode_layer_file_sync_targets',
      'opencode_layer_files',
      'opencode_mcp_servers',
      'opencode_providers',
    ]);
    expect(set.queueJobs.map(({ name }) => name)).toEqual([
      'opencode-config-sync',
      'opencode-layer-files-sync',
      'opencode-mcp-servers.refresh',
      'opencode-providers.refresh',
    ]);
  });

  it('create workspaces in the same place and from the same image as before', () => {
    const clouds = CONTRIBUTORS.flatMap(({ contributes = [] }) =>
      contributes.filter(({ type }) => type === cloudProvider.id).map(({ value }) => (value as CloudProvider).defaults),
    );

    expect(clouds.map(({ location, image }) => `${location} ${image ?? 'default image'}`)).toEqual([
      'fsn1 ubuntu-22.04',
      'fra1 ubuntu-22.04',
      'fra default image',
      'eu-central default image',
      'eu-central-1 default image',
      'germanywestcentral default image',
      'fra01 debian-13',
    ]);
  });
});
