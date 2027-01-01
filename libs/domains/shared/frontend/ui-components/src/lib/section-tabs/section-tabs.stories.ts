import type { Meta, StoryObj } from '@storybook/angular';

import { FpcSectionTabsComponent } from './section-tabs.component';

const meta: Meta<FpcSectionTabsComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** an area has several pages with addresses of their own.

**Instead of:** \`fpc-tab-group\` with own navigation. Tabs inside one page still use \`fpc-tab-group\`.`,
      },
    },
  },
  title: 'Navigation/Section Tabs',
  component: FpcSectionTabsComponent,
  args: {
    ariaLabel: 'Inventory sections',
    active: 'articles',
    tabs: [
      { id: 'warehouses', label: 'Warehouses', link: '/' },
      { id: 'articles', label: 'Articles', link: '/' },
      { id: 'requests', label: 'Requests', link: '/', badge: 3, badgeLabel: 'Pending requests' },
    ],
  },
};

export default meta;
type Story = StoryObj<FpcSectionTabsComponent>;

export const Default: Story = {};
