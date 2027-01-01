import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcBadgeComponent } from '../badge/badge.component';
import { FpcSidebarComponent } from '../sidebar/sidebar.component';

import { FpcSidebarSectionComponent } from './sidebar-section.component';

const meta: Meta<FpcSidebarSectionComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** A group of entries in \`fpc-sidebar\` below the fixed pages, e.g. the user's own services. Long lists page inside the section.

**Pairs with:** \`fpc-sidebar\`, \`fpc-badge\` (icon only, in \`.fpc-sidebar__state\`).`,
      },
    },
  },
  title: 'Navigation/Sidebar section',
  component: FpcSidebarSectionComponent,
  decorators: [moduleMetadata({ imports: [FpcSidebarComponent, FpcSidebarSectionComponent, FpcBadgeComponent] })],
  args: { label: 'Services', page: 1, pageCount: 3, pageSize: 3 },
  render: (args) => ({
    props: args,
    template: `<div class="d-flex border rounded overflow-hidden" style="height: 28rem">
      <fpc-sidebar [collapsed]="false">
        <fpc-sidebar-section [label]="label" [page]="page" [pageCount]="pageCount" [pageSize]="pageSize" (pageChange)="page = $event">
          <a class="sidebar__item" href="#">
            <i class="bi bi-hdd-network"></i>
            <span class="fpc-sidebar__text"><span>Shop</span><span>Cloud server M</span></span>
            <span class="fpc-sidebar__state"><fpc-badge tone="success" icon="play-fill" iconOnly label="Online" /></span>
          </a>
          <a class="sidebar__item active" href="#">
            <i class="bi bi-globe2"></i>
            <span class="fpc-sidebar__text"><span>example.com</span></span>
            <span class="fpc-sidebar__state"><fpc-badge tone="danger" icon="stop-fill" iconOnly label="Stopped" /></span>
          </a>
        </fpc-sidebar-section>
      </fpc-sidebar>
      <div class="flex-grow-1 p-3">Page content</div>
    </div>`,
  }),
};

export default meta;

type Story = StoryObj<FpcSidebarSectionComponent>;

export const Default: Story = {};
