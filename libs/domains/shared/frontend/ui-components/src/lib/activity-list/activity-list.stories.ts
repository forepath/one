import type { Meta, StoryObj } from '@storybook/angular';

import { FpcActivityListComponent } from './activity-list.component';

const meta: Meta<FpcActivityListComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** the history of a record.

**Pairs with:** \`fpc-comments\`.`,
      },
    },
  },
  title: 'Data display/Activity List',
  component: FpcActivityListComponent,
  args: {
    entries: [
      { id: '1', at: '2026-10-29T10:05:00Z', label: 'Created', tone: 'success', actor: 'anna@example.com' },
      { id: '2', at: '2026-10-30T10:05:00Z', label: 'Status changed', tone: 'primary', actor: 'ben@example.com' },
    ],
    title: 'Activity',
    actionLabel: 'Action',
    timeLabel: 'Time',
    actorLabel: 'Actor',
  },
};

export default meta;
type Story = StoryObj<FpcActivityListComponent>;

export const Default: Story = {};
export const Empty: Story = { args: { entries: [] } };
