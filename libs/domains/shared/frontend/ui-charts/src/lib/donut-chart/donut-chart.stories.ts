import type { Meta, StoryObj } from '@storybook/angular';

import { FpcDonutChartComponent } from './donut-chart.component';

const meta: Meta<FpcDonutChartComponent> = {
  parameters: { docs: { description: { component: `**When to use:** shares of a whole.` } } },
  title: 'Charts/Donut Chart',
  component: FpcDonutChartComponent,
  args: {
    slices: [
      { label: 'Hosting', value: 620 },
      { label: 'Support', value: 240 },
      { label: 'Domains', value: 90 },
    ],
    valueFormat: (value) => `${value} €`,
    emptyText: 'No data in this period.',
  },
};

export default meta;
type Story = StoryObj<FpcDonutChartComponent>;

export const Default: Story = {};
export const Loading: Story = { args: { slices: [], loading: true } };
export const Empty: Story = { args: { slices: [] } };
