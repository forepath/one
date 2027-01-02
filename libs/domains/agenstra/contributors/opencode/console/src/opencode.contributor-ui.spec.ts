import {
  assistantConfigurationUi,
  slashCommandsUi,
  toolCallUi,
} from '@forepath/agenstra/frontend/util-contributor-host';
import { listContributions } from '@forepath/shared/frontend/util-contributor-ui';

import { ConfigurationDialogComponent } from './components/configuration-dialog/configuration-dialog.component';
import opencode from './opencode.contributor-ui';
import { ConfigurationPageComponent } from './pages/configuration-page/configuration-page.component';
import { SlashCommandsFacade } from './state/slash-commands/slash-commands.facade';

describe('opencode console part', () => {
  it('brings its page, also under the former address', async () => {
    const [page] = opencode.routes ?? [];

    expect([page.id, page.formerIds, page.area]).toEqual(['agent-config', ['opencode-config'], 'admin']);
    expect(await page.load()).toEqual([{ path: '', component: ConfigurationPageComponent }]);
  });

  it('brings everything for the chat', async () => {
    const [configuration] = listContributions(opencode, assistantConfigurationUi);
    const [commands] = listContributions(opencode, slashCommandsUi);
    const [tools] = listContributions(opencode, toolCallUi);

    expect(await configuration.loadDialog()).toBe(ConfigurationDialogComponent);
    expect(await commands.load()).toBe(SlashCommandsFacade);
    expect(tools.displays()['bash']).toMatchObject({ icon: 'terminal' });
    expect(tools.todoTools).toContain('todowrite');
    expect(tools.subagentTools).toContain('task');
  });
});
