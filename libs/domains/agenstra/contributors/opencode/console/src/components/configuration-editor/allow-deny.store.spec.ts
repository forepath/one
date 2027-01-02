import { TestBed } from '@angular/core/testing';

import { createEditor } from '../../testing/editor.testing';

import { AllowDenyStore } from './allow-deny.store';
import { EntriesStore } from './entries.store';
import { ValuesStore } from './values.store';

const open = (options: Parameters<typeof createEditor>[0]) => ({
  ...createEditor(options),
  allowDeny: TestBed.inject(AllowDenyStore),
  entries: TestBed.inject(EntriesStore),
  values: TestBed.inject(ValuesStore),
});
const inheritedProviders = {
  layer: 'workspace' as const,
  effective: { providers: { openai: { env: ['OPENAI_API_KEY'] } } },
  inheritedAdditive: [{ path: '/providers', keys: ['openai'] }],
};

describe('AllowDenyStore', () => {
  it('removes own entries that are not allowed and brings them back', () => {
    const { values, config } = open({ config: { providers: { openai: { name: 'Mine' } } } });

    values.setStringList('disabled_providers', 'openai');
    expect(config()).toEqual({ disabled_providers: ['openai'] });

    values.setStringList('disabled_providers', '');
    expect(config()).toEqual({ providers: { openai: { name: 'Mine' } } });
  });

  it('does not bring back what a person removed', () => {
    const { values, allowDeny, config } = open({ config: { providers: { openai: { name: 'Mine' } } } });

    values.setStringList('disabled_providers', 'openai');
    allowDeny.forgetRemoved('providers', 'openai');
    values.setStringList('disabled_providers', '');

    expect(config()).toEqual({});
  });

  it('switches off inherited entries that are not allowed, and on again', () => {
    const { values, config } = open(inheritedProviders);

    values.setStringList('disabled_providers', 'openai');
    expect(config()).toEqual({ disabled_providers: ['openai'], providers: { openai: { disabled: true } } });

    values.setStringList('disabled_providers', '');
    expect(config()).toEqual({});
  });

  it('keeps an inherited entry off that a person switched off', () => {
    const { entries, values, config } = open(inheritedProviders);

    entries.setMapEntryBoolean('providers', 'openai', 'disabled', true);
    values.setStringList('disabled_providers', 'anthropic');
    values.setStringList('disabled_providers', '');

    expect(config()).toEqual({ providers: { openai: { disabled: true } } });
  });

  it('only switches off inherited entries after loading', () => {
    const { config } = open({
      ...inheritedProviders,
      config: { disabled_providers: ['openai', 'plain'], providers: { plain: { name: 'Own' } } },
    });

    expect(config()['providers']).toEqual({ plain: { name: 'Own' }, openai: { disabled: true } });
  });

  it('removes the models of providers that are not allowed', () => {
    const { values, config } = open({ config: { model_allow: ['openai/gpt', 'anthropic/sonnet'] } });

    values.setStringList('disabled_providers', 'openai');

    expect(config()['model_allow']).toEqual(['anthropic/sonnet']);
  });

  it('knows which entries are forbidden and whether own servers are allowed', () => {
    const { allowDeny, values } = open({ config: { mcp_allow: ['io.example/files'], disabled_providers: ['openai'] } });

    expect(allowDeny.isForbidden('providers', 'openai')).toBe(true);
    expect(allowDeny.isForbidden('providers', 'anthropic')).toBe(false);
    expect(allowDeny.isForbidden('mcp.servers', 'mine')).toBe(true);
    expect(allowDeny.customMcpAllowed()).toBe(false);

    values.setStringList('mcp_allow', '');
    expect(allowDeny.customMcpAllowed()).toBe(true);
  });

  it('shows provider and model of the default model', () => {
    const { allowDeny } = open({ config: { model: 'openai/gpt' } });

    expect([allowDeny.draftDefaultModelProviderId(), allowDeny.draftDefaultModelId()]).toEqual(['openai', 'gpt']);
  });
});
