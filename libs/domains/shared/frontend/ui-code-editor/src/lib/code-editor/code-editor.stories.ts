import { applicationConfig, type Meta, type StoryObj } from '@storybook/angular';
import { provideMonacoEditor } from 'ngx-monaco-editor-v2';

import { FpcCodeEditorComponent } from './code-editor.component';

const meta: Meta<FpcCodeEditorComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** people write or read code or configuration, such as Compose files and scripts.

**Instead of:** a text area with a monospaced font. Plain remarks stay in a text area.`,
      },
    },
  },
  title: 'Forms/Code editor',
  component: FpcCodeEditorComponent,
  decorators: [applicationConfig({ providers: [provideMonacoEditor()] })],
  args: {
    value: 'services:\n  web:\n    image: nginx:1.29\n',
    language: 'yaml',
    height: '16rem',
    framed: true,
    tabSize: 2,
  },
};

export default meta;
type Story = StoryObj<FpcCodeEditorComponent>;

export const Default: Story = {};
export const ReadOnly: Story = { args: { readOnly: true } };
export const WithoutToolbar: Story = { args: { toolbar: false } };
export const WithSuggestions: Story = { args: { suggestions: true } };
export const Empty: Story = { args: { value: '' } };
