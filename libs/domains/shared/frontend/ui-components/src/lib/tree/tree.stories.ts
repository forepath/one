import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcButtonComponent } from '../button/button.component';

import { FpcTreeActionsDirective } from './tree-actions.directive';
import { FpcTreeComponent } from './tree.component';

const meta: Meta = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** Resource / object trees (Proxmox-style navigation), virtualized with lazy children, health dots, draft marks, count badges and a context-menu event. **Pairs with:** \`fpc-split-pane\`, \`fpc-context-menu\`, \`fpc-search-field\` (filter with \`fpcFilterTree\`).`,
      },
    },
  },
  title: 'Navigation/Tree',
  decorators: [moduleMetadata({ imports: [FpcButtonComponent, FpcTreeActionsDirective, FpcTreeComponent] })],
  render: () => ({
    props: {
      nodes: [
        {
          id: 'cluster',
          label: 'Cluster',
          icon: 'hdd-stack',
          status: 'success',
          badge: 5,
          children: [
            {
              id: 'site:eu',
              label: 'eu-central',
              icon: 'geo-alt',
              children: [
                { id: 'node:n1', label: 'n1', icon: 'hdd-network', status: 'success' },
                { id: 'node:n2', label: 'n2', icon: 'hdd-network', status: 'warning', mark: true, hint: 'draining' },
              ],
            },
            { id: 'site:us', label: 'us-east', icon: 'geo-alt', hasChildren: true },
          ],
        },
      ],
    },
    template: `<div style="height: 320px; width: 300px; border: 1px solid var(--bs-border-color)">
  <fpc-tree ariaLabel="Resources" [nodes]="nodes" [expanded]="['cluster', 'site:eu']" />
</div>`,
  }),
};

export default meta;

export const Default: StoryObj = {};

const FILES = [
  {
    id: 'src',
    label: 'src',
    icon: 'folder2-open',
    hasChildren: true,
    children: [
      { id: 'src/main.ts', label: 'main.ts', icon: 'file-earmark', tone: 'info' },
      { id: 'src/old.ts', label: 'old.ts', icon: 'file-earmark', tone: 'warning' },
    ],
  },
  { id: 'docs', label: 'docs', icon: 'folder', hasChildren: true, loading: true },
];

/** Several nodes, buttons in the rows and a field for the name of a new file. */
export const Files: StoryObj = {
  render: () => ({
    props: { nodes: FILES, draft: { parentId: 'src', placeholder: 'File name', icon: 'file-earmark' } },
    template: `<div style="height: 320px; width: 300px; border: 1px solid var(--bs-border-color)">
  <fpc-tree multiple toggleOnActivate ariaLabel="Files" [nodes]="nodes" [draft]="draft" [expanded]="['src']"
    [selectedIds]="['src/main.ts']">
    <ng-template fpcTreeActions><fpc-button iconOnly size="sm" variant="danger" title="Delete"><i class="bi bi-trash"></i></fpc-button></ng-template>
  </fpc-tree>
</div>`,
  }),
};

export const Empty: StoryObj = {
  render: () => ({ template: `<fpc-tree [nodes]="[]" emptyText="No files" />` }),
};
