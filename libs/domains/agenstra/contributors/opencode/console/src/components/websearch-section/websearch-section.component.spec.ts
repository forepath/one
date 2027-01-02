import { TestBed } from '@angular/core/testing';

import { createEditor, showSection } from '../../testing/editor.testing';
import { SecretsStore } from '../configuration-editor/secrets.store';

import { WebsearchSectionComponent } from './websearch-section.component';

describe('WebsearchSectionComponent', () => {
  it('switches the search on with a provider, and off', async () => {
    const { config } = createEditor();
    const page = await showSection(WebsearchSectionComponent);

    expect(() => page.row('Provider')).toThrow();
    await page.enter('Enable websearch', true);
    expect(config()).toEqual({ websearch: { provider: 'exa' } });
    expect(page.isChanged('Enable websearch')).toBe(true);

    await page.enter('Provider', 'tavily');
    expect(config()).toEqual({ websearch: { provider: 'tavily' } });

    await page.enter('Enable websearch', false);
    expect(config()).toEqual({ websearch: false });
    expect(page.isChanged('Enable websearch')).toBe(false);
  });

  it('takes new secrets for the network', async () => {
    createEditor({ secretKeys: ['HTTP_PROXY'] });
    const page = await showSection(WebsearchSectionComponent);

    expect(page.row('HTTP_PROXY').textContent).toContain('Set (enter new value to rotate, clear to remove)');
    expect(page.row('NO_PROXY').textContent).toContain('Not set');
    await page.enter('#agentConfigNetwork_NO_PROXY', 'localhost');

    expect(TestBed.inject(SecretsStore).secretDrafts()).toEqual({ NO_PROXY: 'localhost' });
    expect(page.isChanged('NO_PROXY')).toBe(true);
  });
});
