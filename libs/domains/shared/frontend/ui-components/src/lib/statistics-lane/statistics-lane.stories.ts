import { type Meta, moduleMetadata, type StoryObj } from '@storybook/angular';

import { FpcKeyValueListComponent } from '../key-value-list/key-value-list.component';
import { FpcPanelComponent } from '../panel/panel.component';

import { FpcStatisticsLaneComponent } from './statistics-lane.component';

const meta: Meta<FpcStatisticsLaneComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** a page shows key figures and charts next to its list.

**Pairs with:** \`fpc-panel\` with \`fpc-key-value-list\` or a chart from \`ui-charts\`, and \`fpcListQueryState\` for the filters.`,
      },
    },
  },
  title: 'Layout/Statistics lane',
  component: FpcStatisticsLaneComponent,
  decorators: [moduleMetadata({ imports: [FpcKeyValueListComponent, FpcPanelComponent] })],
  args: { title: 'Statistics', scope: '1/1/2027 to today', period: { from: '2027-01-01', to: '' }, error: null },
  render: (args) => ({
    props: { ...args, items: [{ key: 'net', label: 'Turnover', value: '€12,400.00' }] },
    template: `<div style="height: 360px; width: 420px">
  <fpc-statistics-lane [title]="title" [scope]="scope" [period]="period" [error]="error" [filtersOpen]="filtersOpen">
    <fpc-panel title="Key figures"><fpc-key-value-list [items]="items" /></fpc-panel>
  </fpc-statistics-lane>
</div>`,
  }),
};

export default meta;
type Story = StoryObj<FpcStatisticsLaneComponent>;

export const Default: Story = {};
export const FiltersOpen: Story = { args: { filtersOpen: true } };
export const WithoutPeriod: Story = { args: { period: null, scope: 'All projects' } };
export const Failed: Story = { args: { error: 'The figures could not be loaded.' } };
