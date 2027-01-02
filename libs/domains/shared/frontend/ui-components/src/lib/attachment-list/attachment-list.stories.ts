import type { Meta, StoryObj } from '@storybook/angular';

import { FpcAttachmentListComponent } from './attachment-list.component';

const meta: Meta<FpcAttachmentListComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** the files of a record.

**Uses:** \`fpc-file-drop\` and \`fpc-list-editor\`.`,
      },
    },
  },
  title: 'Data display/Attachment List',
  component: FpcAttachmentListComponent,
  args: {
    items: [
      { id: '1', fileName: 'offer.pdf', byteSize: 153600 },
      { id: '2', fileName: 'plan.png', byteSize: 2411724 },
    ],
    editable: true,
    label: 'Attachments',
    addLabel: 'Add attachment',
    downloadLabel: 'Download attachment',
    emptyText: 'No attachments yet.',
  },
};

export default meta;
type Story = StoryObj<FpcAttachmentListComponent>;

export const Default: Story = {};
export const Empty: Story = { args: { items: [] } };
export const ReadOnly: Story = { args: { editable: false } };
