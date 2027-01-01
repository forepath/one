import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcBadgeComponent } from '../badge/badge.component';
import { FpcTableCellDirective } from '../data-table/data-table.component';
import { FpcListToolbarComponent } from '../list-toolbar/list-toolbar.component';
import { FpcSearchFieldComponent } from '../search-field/search-field.component';

import { FpcLaneBoardComponent } from './lane-board.component';

interface Card {
  id: string;
  title: string;
  priority: string;
}

const LANES = [
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'done', label: 'Done' },
];
const ROWS = {
  todo: [
    { id: 'a', title: 'Fix invoice rounding', priority: 'High' },
    { id: 'b', title: 'Rotate API tokens', priority: 'Low' },
  ],
  in_progress: [{ id: 'c', title: 'Add DATEV export', priority: 'Medium' }],
  done: [],
};
const meta: Meta<FpcLaneBoardComponent<Card>> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** entries that move through states, such as tickets. Cards can be dragged to another lane.

**Pairs with:** \`fpc-list-toolbar\` in \`[fpcLaneBoardToolbar]\`, \`ng-template[fpcTableCell]\` for the cells.`,
      },
    },
  },
  title: 'Layout/Lane Board',
  component: FpcLaneBoardComponent,
  decorators: [
    moduleMetadata({
      imports: [FpcBadgeComponent, FpcListToolbarComponent, FpcSearchFieldComponent, FpcTableCellDirective],
    }),
  ],
  args: {
    lanes: LANES,
    rows: ROWS,
    filteredLanes: [],
    columns: [
      { id: 'title', header: 'Ticket', value: (row) => row.title },
      { id: 'priority', header: 'Priority', value: (row) => row.priority },
    ],
    rowId: (row) => row.id,
    rowMenu: () => [{ id: 'open', label: 'Open', icon: 'box-arrow-up-right' }],
    dropGroup: 'story',
    rowDraggable: true,
    loading: false,
    emptyText: 'Drop tickets here',
    noMatchText: 'No search results',
    selectedLane: 'todo',
  },
  render: (args) => ({
    props: args,
    template: `<div class="d-flex" style="height: 26rem">
      <fpc-lane-board class="w-100" [lanes]="lanes" [rows]="rows" [filteredLanes]="filteredLanes" [columns]="columns"
        [rowId]="rowId" [rowMenu]="rowMenu" [dropGroup]="dropGroup" [rowDraggable]="rowDraggable" [loading]="loading"
        [emptyText]="emptyText" [noMatchText]="noMatchText" [(selectedLane)]="selectedLane" [activeRowId]="activeRowId">
        <fpc-list-toolbar fpcLaneBoardToolbar>
          <fpc-search-field fpcListToolbarLead [bordered]="false" placeholder="Search tickets" ariaLabel="Search tickets" />
        </fpc-list-toolbar>
        <ng-template fpcTableCell="priority" let-row><fpc-badge tone="neutral">{{ row.priority }}</fpc-badge></ng-template>
      </fpc-lane-board>
    </div>`,
  }),
};

export default meta;
type Story = StoryObj<FpcLaneBoardComponent<Card>>;

export const Default: Story = {};
export const Loading: Story = { args: { loading: true } };
export const Empty: Story = { args: { rows: {} } };
export const NoSearchResults: Story = { args: { rows: {}, filteredLanes: LANES.map(({ id }) => id) } };
export const OpenCard: Story = { args: { activeRowId: 'c' } };
export const Locked: Story = { args: { rowDraggable: false } };
