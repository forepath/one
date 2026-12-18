import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcBadgeComponent } from '../badge/badge.component';
import { FpcFormControlComponent } from '../form-control/form-control.component';
import { FpcFormFieldComponent } from '../form-field/form-field.component';

import { FpcCollapsibleCardComponent } from './collapsible-card.component';

const meta: Meta<FpcCollapsibleCardComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** An optional section of a form or detail view that most users can leave alone (defaults, routing, registries, automation settings): a titled card, collapsed by default. The whole header toggles it; the chevron is the keyboard control.

**Options:** \`[(expanded)]\` keeps the state outside (e.g. across a modal swap), \`forceOpen\` opens it while a field inside needs attention, \`warning\` shows a warning badge in front of the title, \`flush\` lets a nested data table run edge to edge. Slots: \`[fpcCollapsibleCardTitle]\` (after the title), \`[fpcCollapsibleCardActions]\` (header actions; their clicks do not toggle). Localize Show / Hide with \`provideFpcCollapsibleCardLabels\`.`,
      },
    },
  },

  title: 'Forms/Collapsible Card',
  component: FpcCollapsibleCardComponent,
  decorators: [
    moduleMetadata({
      imports: [FpcCollapsibleCardComponent, FpcBadgeComponent, FpcFormFieldComponent, FpcFormControlComponent],
    }),
  ],
  args: {
    title: 'Provider defaults',
    collapseId: 'storyCollapsible',
    warning: null,
  },
  render: (args) => ({
    props: args,
    template: `<div style="max-width: 32rem">
            <fpc-collapsible-card [title]="title" [collapseId]="collapseId" [warning]="warning">
                <fpc-badge fpcCollapsibleCardTitle tone="neutral" size="sm">2</fpc-badge>
                <fpc-form-field forId="storyRegion" label="Default region">
                    <fpc-form-control controlId="storyRegion" />
                </fpc-form-field>
            </fpc-collapsible-card>
        </div>`,
  }),
};

export default meta;

type Story = StoryObj<FpcCollapsibleCardComponent>;

export const Default: Story = {};

export const WithWarning: Story = {
  args: { title: 'Billing currency', warning: 'The billing currency cannot be changed while something is still open' },
};
