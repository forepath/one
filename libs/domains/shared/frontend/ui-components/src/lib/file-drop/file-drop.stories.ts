import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcButtonComponent } from '../button/button.component';

import { FpcFileDropComponent } from './file-drop.component';

const meta: Meta<FpcFileDropComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** every place that takes files. Drop, paste and the file dialog have the same limits.

**Pairs with:** \`fpc-attachment-list\`. The page uploads the files and says why one was rejected.`,
      },
    },
  },
  title: 'Forms/File Drop',
  component: FpcFileDropComponent,
  decorators: [moduleMetadata({ imports: [FpcButtonComponent] })],
  args: { accept: 'application/pdf,.pdf', multiple: false, disabled: false, progress: null, error: null },
  render: (args) => ({
    props: args,
    template: `<fpc-file-drop #files [accept]="accept" [multiple]="multiple" [disabled]="disabled" [progress]="progress"
      [error]="error" [maxBytes]="maxBytes">
      <div class="border rounded p-4 text-center">
        <p class="text-body-secondary small">Drop a PDF here</p>
        <fpc-button variant="secondary" [disabled]="disabled" (clicked)="files.browse()">Choose a file</fpc-button>
      </div>
    </fpc-file-drop>`,
  }),
};

export default meta;
type Story = StoryObj<FpcFileDropComponent>;

export const Default: Story = {};
export const Uploading: Story = { args: { progress: 40, disabled: true } };
export const Rejected: Story = { args: { error: 'The PDF is larger than 15 MiB.' } };
export const Disabled: Story = { args: { disabled: true } };
