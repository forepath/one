import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcMadeInBadgeComponent } from './made-in-badge.component';

const meta: Meta<FpcMadeInBadgeComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** The "Made in Germany" label next to the logo in the header of a brand site.

**When not to:** Other origins or claims: use \`fpc-badge\`.`,
      },
    },
  },

  title: 'Data Display/Made In Badge',
  component: FpcMadeInBadgeComponent,
  decorators: [moduleMetadata({ imports: [FpcMadeInBadgeComponent] })],
};

export default meta;

type Story = StoryObj<FpcMadeInBadgeComponent>;

export const Default: Story = {};
