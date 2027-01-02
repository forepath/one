import type { Meta, StoryObj } from '@storybook/angular';

import { FpcCommentsComponent } from './comments.component';

const meta: Meta<FpcCommentsComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** comments of a ticket, an order or another record.

**Pairs with:** \`fpc-activity-list\`.`,
      },
    },
  },
  title: 'Data display/Comments',
  component: FpcCommentsComponent,
  args: {
    comments: [
      { id: '1', createdAt: '2026-10-29T10:05:00Z', author: 'anna@example.com', body: 'Please check the address.' },
      { id: '2', createdAt: '2026-10-29T12:30:00Z', author: null, body: 'Done.' },
    ],
    canAdd: true,
    saving: false,
    title: 'Comments',
    placeholder: 'Add a comment...',
    addLabel: 'Add',
    emptyText: 'No comments yet.',
    unknownAuthorTitle: 'Author not available',
  },
};

export default meta;
type Story = StoryObj<FpcCommentsComponent>;

export const Default: Story = {};
export const Empty: Story = { args: { comments: [] } };
export const Saving: Story = { args: { saving: true } };
export const ReadOnly: Story = { args: { canAdd: false } };
