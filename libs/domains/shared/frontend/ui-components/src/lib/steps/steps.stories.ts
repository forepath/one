import type { Meta, StoryObj } from '@storybook/angular';

import { FpcStepsComponent } from './steps.component';

const meta: Meta<FpcStepsComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** a wizard has its buttons somewhere else, such as in the footer of a dialog.

**Instead of:** own circles with numbers. Wizards with content and buttons in one place use \`fpc-stepper\`.`,
      },
    },
  },
  title: 'Navigation/Steps',
  component: FpcStepsComponent,
  args: {
    steps: [
      { id: 'plan', label: 'Plan' },
      { id: 'addons', label: 'Add-ons', optional: true },
      { id: 'summary', label: 'Summary' },
    ],
    active: 1,
    ariaLabel: 'Order',
    optionalLabel: 'optional',
  },
};

export default meta;
type Story = StoryObj<FpcStepsComponent>;

export const Default: Story = {};
export const Prominent: Story = { args: { prominent: true } };
export const Selectable: Story = { args: { selectable: true } };
export const Completed: Story = { args: { completed: true, prominent: true } };
export const Faulty: Story = {
  args: {
    steps: [
      { id: 'plan', label: 'Plan', invalid: true },
      { id: 'summary', label: 'Summary' },
    ],
  },
};
