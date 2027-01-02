import { TestBed } from '@angular/core/testing';

import { createEditor, showSection } from '../../testing/editor.testing';
import { SecretsStore } from '../configuration-editor/secrets.store';
import { McpServersStore } from '../mcp-section/mcp-servers.store';

import { McpOauthFieldsComponent } from './mcp-oauth-fields.component';

const entry = { key: 'far', inherited: false, summary: '', dirty: false, deleted: false };

describe('McpOauthFieldsComponent', () => {
  it('changes how the server is signed in to', async () => {
    const { config } = createEditor({ config: { mcp: { servers: { far: { type: 'remote', url: 'u' } } } } });
    const page = await showSection(McpOauthFieldsComponent, { entryKey: 'far', entry });

    await page.enter('OAuth client id', 'id');
    await page.enter('OAuth client secret', 'hidden');
    await page.enter('OAuth scope', 'read');
    await page.enter('OAuth callback port', '9000');
    await page.enter('OAuth redirect URI', 'http://localhost');

    expect(config()).toEqual({
      mcp: {
        servers: {
          far: {
            type: 'remote',
            url: 'u',
            oauth: { client_id: 'id', scope: 'read', callback_port: 9000, redirect_uri: 'http://localhost' },
          },
        },
      },
    });
    expect(TestBed.inject(SecretsStore).secretDrafts()).toEqual({
      [TestBed.inject(McpServersStore).oauthSecretKey('far')]: 'hidden',
    });
    expect(page.field('OAuth client secret').type).toBe('password');
  });

  it('cannot be changed for an inherited server', async () => {
    createEditor({ layer: 'workspace' });
    const page = await showSection(McpOauthFieldsComponent, { entryKey: 'far', entry: { ...entry, inherited: true } });

    expect(page.field('OAuth client id').disabled).toBe(true);
  });
});
