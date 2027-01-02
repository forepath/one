import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { REGISTRY_SERVERS, createEditor } from '../../testing/editor.testing';
import { normalizeCatalogMcpServer } from '../../utils/catalog.utils';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

import { McpServersStore } from './mcp-servers.store';

const [FILES, LINEAR, NOTHING] = REGISTRY_SERVERS.map((server) => normalizeCatalogMcpServer(server));
const open = (options: Parameters<typeof createEditor>[0] = {}) => ({
  ...createEditor(options),
  servers: TestBed.inject(McpServersStore),
});
const entriesOf = (config: Record<string, unknown>) =>
  ((config['mcp'] as Record<string, unknown> | undefined)?.['servers'] ?? {}) as Record<string, object>;

describe('McpServersStore', () => {
  it('adds a server of the registry', () => {
    const { servers, config } = open({ config: { mcp_allow: ['io.example/files'] } });

    servers.addRegistryServer(FILES);
    const key = servers.mcpMapExpandedKey() as string;

    expect(entriesOf(config())[key]).toMatchObject({
      type: 'local',
      registry: 'io.example/files',
      secretEnv: ['FILES_TOKEN'],
    });
    expect(servers.isFromRegistry(key)).toBe(true);

    servers.setType(key, 'remote');
    servers.addSecretName(key, 'secretEnv');
    servers.removeSecretName(key, 'secretEnv', 'FILES_TOKEN');
    expect(entriesOf(config())[key]).toMatchObject({ type: 'local', secretEnv: ['FILES_TOKEN'] });
  });

  it('says when the registry does not know how to start a server', () => {
    const { servers, notify, config } = open();

    servers.addRegistryServer(NOTHING);

    expect(notify.error).toHaveBeenCalledWith('Could not seed this MCP server from the registry catalog');
    expect(config()).toEqual({});
  });

  it('adds no server that is not allowed', () => {
    const { servers, config } = open({ config: { mcp_deny: ['io.example/files'] } });

    servers.addRegistryServer(FILES);

    expect(entriesOf(config())).toEqual({});
  });

  it('adds a server of its own with secrets', () => {
    const { servers, config } = open();

    servers.addCustomMcpServer();
    servers.toggleCustomMcpMode();
    servers.draftCustomMcpServerId.set(' mine ');
    servers.addCustomMcpServer();
    servers.draftMcpSecretEnvName.set(' TOKEN ');
    servers.addSecretName('mine', 'secretEnv');
    servers.draftMcpSecretEnvName.set('TOKEN');
    servers.addSecretName('mine', 'secretEnv');
    servers.draftMcpSecretHeaderName.set('Authorization');
    servers.addSecretName('mine', 'secretHeaders');
    servers.removeSecretName('mine', 'secretHeaders', 'Authorization');

    expect(entriesOf(config())).toEqual({
      mine: { type: 'local', command: [], secretEnv: ['TOKEN'], secretHeaders: [] },
    });
    expect([servers.isCustomMcpMode(), servers.mcpMapExpandedKey()]).toEqual([false, 'mine']);
  });

  it('opens the field for an own server only where that is allowed', () => {
    const { servers } = open({ config: { mcp_allow: ['io.example/files'] } });

    servers.toggleCustomMcpMode();

    expect(servers.isCustomMcpMode()).toBe(false);
  });

  it('shows the fields for OAuth where a server may use it', () => {
    const { servers } = open({
      config: { mcp: { servers: { near: { type: 'local', command: [] }, far: { type: 'remote', url: 'https://x' } } } },
    });

    servers.addRegistryServer(LINEAR);

    expect(servers.showOauthFields('near')).toBe(false);
    expect(servers.showOauthFields('far')).toBe(true);
    expect(servers.showOauthFields(servers.mcpMapExpandedKey() as string)).toBe(true);
  });

  it('shows the fields for OAuth of an inherited server only with values', () => {
    const far = { type: 'remote', url: 'https://x' };
    const { servers } = open({
      layer: 'workspace',
      effective: { mcp: { servers: { far, known: { ...far, oauth: { client_id: 'id' } } } } },
      inheritedAdditive: [{ path: '/mcp/servers', keys: ['far', 'known'] }],
    });

    expect([servers.showOauthFields('far'), servers.showOauthFields('known')]).toEqual([false, true]);
  });

  it('shows the state of running servers', () => {
    const { servers, facade } = open({ layer: 'agent', config: { mcp: { servers: { near: { type: 'local' } } } } });

    expect(servers.mcpServerEntries()[0].badges).toBeUndefined();
    facade.listMcpStatuses.mockReturnValue(of({ near: { name: 'near', status: 'failed' } }));
    TestBed.inject(McpRuntimeStore).refreshStatuses();

    expect(servers.mcpServerEntries()[0].badges).toEqual([{ label: 'Failed', color: 'danger' }]);
  });
});
