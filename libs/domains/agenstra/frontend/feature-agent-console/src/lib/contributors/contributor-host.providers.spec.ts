import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  CONFIGURATION_APPLIED_EVENTS,
  SLASH_COMMAND_LOADER,
} from '@forepath/agenstra/frontend/data-access-agent-console';
import { ENVIRONMENT } from '@forepath/agenstra/frontend/util-configuration';
import {
  type AgenstraUi,
  CODE_EDITOR,
  defineAgenstraContributorUi,
  slashCommandsUi,
} from '@forepath/agenstra/frontend/util-contributor-host';
import { ClipboardService, NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { API_URL, CLIPBOARD, NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';
import { lastValueFrom, of } from 'rxjs';

import { provideContributors } from './contributor-host.providers';
import { CONTRIBUTOR_UIS } from './contributor-uis.token';
import { createSampleAssistant } from './testing/sample-assistant.testing';

jest.mock('../file-editor/monaco-editor-wrapper/monaco-editor-wrapper.component', () => ({
  MonacoEditorWrapperComponent: class {},
}));

const createCommands = (key: string, name: string): AgenstraUi => {
  @Injectable()
  class Source {
    readonly listCommands = jest.fn(() => of([{ name }]));
  }

  return defineAgenstraContributorUi({
    key,
    displayName: () => key,
    state: async () => [Source],
    contributes: [slashCommandsUi({ load: async () => Source })],
  });
};

describe('provideContributors', () => {
  const notify = {};
  const clipboard = {};
  const open = (uis: AgenstraUi[]) =>
    TestBed.configureTestingModule({
      providers: [
        { provide: ENVIRONMENT, useValue: { console: { urls: { restApi: '/api' } } } },
        { provide: NotifyService, useValue: notify },
        { provide: ClipboardService, useValue: clipboard },
        provideContributors(uis),
      ],
    });

  it('gives contributors what they may use from the console', async () => {
    const uis = [createSampleAssistant()];

    open(uis);
    expect(TestBed.inject(CONTRIBUTOR_UIS)).toBe(uis);
    expect(TestBed.inject(API_URL)).toBe('/api');
    expect(TestBed.inject(NOTIFY)).toBe(notify);
    expect(TestBed.inject(CLIPBOARD)).toBe(clipboard);
    expect(TestBed.inject(CONFIGURATION_APPLIED_EVENTS)).toEqual(['sampleApplied']);
    expect(await TestBed.inject(CODE_EDITOR)()).toBeDefined();
  });

  it('asks every assistant for its commands', async () => {
    open([createCommands('one', '/a'), createCommands('two', '/b')]);

    expect(await lastValueFrom(TestBed.inject(SLASH_COMMAND_LOADER)('c', 'a'))).toEqual([
      { name: '/a' },
      { name: '/b' },
    ]);
  });

  it('knows no commands without an assistant', async () => {
    open([]);

    expect(await lastValueFrom(TestBed.inject(SLASH_COMMAND_LOADER)('c', 'a'))).toEqual([]);
  });
});
