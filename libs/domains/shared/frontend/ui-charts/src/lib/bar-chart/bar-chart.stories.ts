import type { Meta, StoryObj } from '@storybook/angular';

import { FpcBarChartComponent } from './bar-chart.component';

const meta: Meta<FpcBarChartComponent> = {
  parameters: { docs: { description: { component: `**When to use:** comparison of values.` } } },
  title: 'Charts/Bar Chart',
  component: FpcBarChartComponent,
  args: {
    categories: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    series: [
      { name: 'Income', data: [120, 180, 90, 210, 260, 240], color: 'var(--bs-success)' },
      { name: 'Expense', data: [80, 95, 110, 90, 130, 120], color: 'var(--bs-danger)' },
    ],
    valueFormat: (value) => `${value.toFixed(2)} €`,
    axisFormat: (value) => `${value} €`,
    emptyText: 'No data in this period.',
  },
};

export default meta;
type Story = StoryObj<FpcBarChartComponent>;

export const Default: Story = {};
export const Stacked: Story = { args: { stacked: true } };
export const Horizontal: Story = {
  args: { horizontal: true, categories: ['Sales', 'Service', 'Development', 'Warehouse', 'Management', 'Others'] },
};
export const Loading: Story = { args: { categories: [], loading: true } };
export const Empty: Story = { args: { categories: [] } };
