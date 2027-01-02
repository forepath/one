import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  assistantConfigurationUi,
  slashCommandsUi,
  toolCallUi,
} from '@forepath/agenstra/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { CONTRIBUTOR_UIS } from './contributor-uis';

const pages = readFileSync(join(__dirname, '../../page-list.txt'), 'utf8')
  .trim()
  .split('\n')
  .map((line) => line.split(':')[0]);

describe('CONTRIBUTOR_UIS', () => {
  it('have keys and pages of their own', () => {
    const keys = CONTRIBUTOR_UIS.map(({ key }) => key);
    const ids = CONTRIBUTOR_UIS.flatMap(({ routes = [] }) => routes.map(({ id }) => id));

    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !pages.includes(`/${id}`))).toEqual([]);
  });

  it('bring along everything that the chat needs from an assistant', () => {
    const [assistant] = CONTRIBUTOR_UIS.filter((ui) => listContributions(ui, assistantConfigurationUi).length > 0);

    expect(assistant.key).toBe('opencode');
    expect(listContributions(assistant, slashCommandsUi)).toHaveLength(1);
    expect(listContributions(assistant, toolCallUi)).toHaveLength(1);
    expect(assistant.routes?.map(({ id }) => id)).toContain(
      listContributions(assistant, assistantConfigurationUi)[0].pageId,
    );
  });
});
