import { type Type, signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { of } from 'rxjs';

import { DraftStore } from '../components/configuration-editor/draft.store';
import { EditorContextStore } from '../components/configuration-editor/editor-context.store';
import { EditorSessionStore } from '../components/configuration-editor/editor-session.store';
import { EDITOR_STORES } from '../constants/editor-stores.constants';
import { ConfigurationFacade } from '../state/configuration/configuration.facade';
import type {
  ConfigurationLayer,
  OpencodeConfigDto,
  OpencodeMcpServerDto,
  OpencodeProviderDto,
} from '../types/configuration.types';
import type { EditorPresentation } from '../types/editor.types';

export const CATALOG_PROVIDERS: OpencodeProviderDto[] = [
  {
    id: 'anthropic',
    name: 'Anthropic',
    env: ['ANTHROPIC_API_KEY'],
    models: [
      { id: 'sonnet', name: 'Sonnet' },
      { id: 'haiku', name: 'haiku' },
    ],
  },
  { id: 'openai', name: 'OpenAI', env: ['OPENAI_API_KEY'], models: [{ id: 'gpt', name: 'GPT' }] },
  { id: 'plain', name: 'Plain', env: [], models: [] },
];

const registryServer = (server: Partial<OpencodeMcpServerDto> & { name: string }): OpencodeMcpServerDto => ({
  title: server.name,
  description: '',
  version: '1.0.0',
  status: 'active',
  packages: [],
  remotes: [],
  ...server,
});

export const REGISTRY_SERVERS: OpencodeMcpServerDto[] = [
  registryServer({
    name: 'io.example/files',
    title: 'Files',
    packages: [
      {
        registryType: 'npm',
        identifier: '@example/files',
        version: '1.0.0',
        transport: { type: 'stdio' },
        environmentVariables: [{ name: 'FILES_TOKEN', isSecret: true }],
      },
    ],
  }),
  registryServer({
    name: 'io.example/linear',
    title: 'Linear',
    remotes: [{ type: 'streamable-http', url: 'https://linear.example/oauth/mcp' }],
  }),
  registryServer({ name: 'io.example/nothing', title: 'Nothing' }),
];

export interface EditorOptions extends Partial<OpencodeConfigDto> {
  layer?: ConfigurationLayer;
  presentation?: EditorPresentation;
  /** Leaves the draft empty, as before the configuration is there. */
  unloaded?: boolean;
}

const configurationOf = ({
  config,
  overrides,
  secretKeys,
  ...rest
}: Partial<OpencodeConfigDto>): OpencodeConfigDto => ({
  config: config ?? {},
  overrides: overrides ?? {},
  secretKeys: secretKeys ?? [],
  ...rest,
});

type FacadeMock = Record<
  | 'load'
  | 'save'
  | 'searchProviders'
  | 'findProvider'
  | 'searchMcpServers'
  | 'findMcpServer'
  | 'listAgents'
  | 'listMcpStatuses'
  | 'startMcpAuth'
  | 'completeMcpAuth',
  jest.Mock
>;

/** What an editor shows and tells in a test. */
export interface EditorSetup {
  facade: FacadeMock;
  notify: Record<'success' | 'error' | 'info' | 'warning', jest.Mock>;
  host: Record<'saved' | 'editPathFile' | 'openExternalUrl', jest.Mock>;
  draft: DraftStore;
  config: () => Record<string, unknown>;
}

const createFacade = (configuration: OpencodeConfigDto): FacadeMock => ({
  load: jest.fn(() => of(configuration)),
  save: jest.fn((_target: unknown, payload: Partial<OpencodeConfigDto>) =>
    of(configurationOf({ ...configuration, config: payload.config, overrides: payload.overrides })),
  ),
  searchProviders: jest.fn(() => of(CATALOG_PROVIDERS)),
  findProvider: jest.fn((id: string) => of(CATALOG_PROVIDERS.find((provider) => provider.id === id) ?? null)),
  searchMcpServers: jest.fn(() => of(REGISTRY_SERVERS)),
  findMcpServer: jest.fn((name: string) => of(REGISTRY_SERVERS.find((server) => server.name === name) ?? null)),
  listAgents: jest.fn(() => of([{ name: 'build', mode: 'primary', builtIn: true }])),
  listMcpStatuses: jest.fn(() => of({})),
  startMcpAuth: jest.fn(() => of({ authorizationUrl: 'https://login.example' })),
  completeMcpAuth: jest.fn(() => of({ name: 'linear', status: 'connected' })),
});

/** The stores of an editor with a configuration, and what they tell their surroundings. */
export function createEditor({
  layer = 'global',
  presentation = 'page',
  unloaded,
  ...configuration
}: EditorOptions = {}): EditorSetup {
  const facade = createFacade(configurationOf(configuration));
  const notify = { success: jest.fn(), error: jest.fn(), info: jest.fn(), warning: jest.fn() };
  const host = { saved: jest.fn(), editPathFile: jest.fn(), openExternalUrl: jest.fn() };

  TestBed.configureTestingModule({
    providers: [
      ...EDITOR_STORES,
      { provide: ConfigurationFacade, useValue: facade },
      { provide: NOTIFY, useValue: notify },
    ],
  });
  TestBed.inject(EditorContextStore).connect({
    layer: signal(layer),
    clientId: signal(layer === 'global' ? null : 'client-1'),
    agentId: signal(layer === 'agent' ? 'agent-1' : null),
    presentation: signal(presentation),
    ...host,
  });

  if (!unloaded) TestBed.inject(EditorSessionStore).load();

  const draft = TestBed.inject(DraftStore);

  return { facade, notify, host, draft, config: () => draft.config() as Record<string, unknown> };
}

/** A shown part of the editor and how a person uses it. */
export class SectionPage<T> {
  constructor(readonly fixture: ComponentFixture<T>) {}

  get element(): HTMLElement {
    return this.fixture.nativeElement as HTMLElement;
  }

  get text(): string {
    return (this.element.textContent ?? '').replace(/\s+/g, ' ');
  }

  async settle(): Promise<void> {
    for (let round = 0; round < 3; round++) {
      this.fixture.detectChanges();
      await this.fixture.whenStable();
    }

    this.fixture.detectChanges();
  }

  row(title: string): HTMLElement {
    const found = Array.from(this.element.querySelectorAll<HTMLElement>('.agent-config-settings-row')).find(
      (row) => row.querySelector('.agent-config-settings-row__title')?.textContent?.trim() === title,
    );

    if (!found) throw new Error(`There is no row "${title}"`);

    return found;
  }

  isChanged(title: string): boolean {
    return this.row(title).classList.contains('agent-config-settings-row--dirty');
  }

  /** The field of a row, or the one that a selector finds. */
  field(titleOrSelector: string): HTMLInputElement {
    const scope = /^[#.[]/.test(titleOrSelector)
      ? this.element.querySelector<HTMLInputElement>(titleOrSelector)
      : this.row(titleOrSelector).querySelector<HTMLInputElement>('input, select, textarea');

    if (!scope) throw new Error(`There is no field "${titleOrSelector}"`);

    return scope;
  }

  async enter(titleOrSelector: string, value: string | boolean): Promise<void> {
    const field = this.field(titleOrSelector);

    if (typeof value === 'boolean') {
      if (field.checked !== value) field.click();
    } else {
      field.value = value;
      field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    }

    await this.settle();
  }

  buttons(name: string, scope: HTMLElement = this.element): HTMLButtonElement[] {
    return Array.from(scope.querySelectorAll('button')).filter(
      (button) => button.getAttribute('aria-label') === name || button.textContent?.trim() === name,
    );
  }

  async press(name: string, index = 0): Promise<void> {
    const button = this.buttons(name)[index];

    if (!button) throw new Error(`There is no button "${name}"`);

    button.click();
    await this.settle();
  }
}

export async function showSection<T>(type: Type<T>, inputs: Record<string, unknown> = {}): Promise<SectionPage<T>> {
  const fixture = TestBed.createComponent(type);

  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);

  const page = new SectionPage(fixture);

  await page.settle();

  return page;
}
