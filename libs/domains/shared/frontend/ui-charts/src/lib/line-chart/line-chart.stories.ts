import type { Meta, StoryObj } from '@storybook/angular';

import { FpcLineChartComponent } from './line-chart.component';

const meta: Meta<FpcLineChartComponent> = {
  parameters: { docs: { description: { component: `**When to use:** development over time.` } } },
  title: 'Charts/Line Chart',
  component: FpcLineChartComponent,
  args: {
    categories: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    series: [{ name: 'Turnover', data: [120, 180, 90, 210, 260, 240] }],
    valueFormat: (value) => `${value.toFixed(2)} €`,
    axisFormat: (value) => `${value} €`,
    emptyText: 'No data in this period.',
  },
};

export default meta;
type Story = StoryObj<FpcLineChartComponent>;

export const Default: Story = {};
export const SeveralLines: Story = {
  args: {
    area: false,
    series: [
      { name: 'Income', data: [120, 180, 90, 210, 260, 240], color: 'var(--bs-success)' },
      { name: 'Expense', data: [80, 95, 110, 90, 130, 120], color: 'var(--bs-danger)' },
    ],
  },
};
export const Loading: Story = { args: { categories: [], loading: true } };
export const Empty: Story = { args: { categories: [] } };
