import type { Meta, StoryObj } from '@storybook/angular';

import { FpcEditableTextComponent } from './editable-text.component';

const meta: Meta<FpcEditableTextComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** a short text that is mostly read, such as the title of a dialog.

**Instead of:** an own field with a click handler. Forms use \`fpc-form-control\`.`,
      },
    },
  },
  title: 'Forms/Editable Text',
  component: FpcEditableTextComponent,
  args: { value: 'New website', ariaLabel: 'Title', editable: true, saving: false },
};

export default meta;
type Story = StoryObj<FpcEditableTextComponent>;

export const Default: Story = {};
export const ReadOnly: Story = { args: { editable: false } };
export const LongText: Story = {
  args: { value: 'A very long title that does not fit into the head of the dialog and is cut off. '.repeat(4) },
};
