import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';
import { action } from 'storybook/actions';

import { FpcToastComponent } from './toast.component';

const meta: Meta<FpcToastComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** Transient success/error messages.

**Pairs with:** \`fpc-toast-container\` for stacking. In the consoles use \`NotifyService\` (toast + notification center) instead of placing toasts by hand.

Hovering or focusing a toast pauses its \`delay\` countdown; \`actionLabel\` adds a button that emits \`action\`.`,
      },
    },
  },

  title: 'Feedback/Toast',
  component: FpcToastComponent,
  decorators: [moduleMetadata({ imports: [FpcToastComponent] })],
  argTypes: {
    variant: { control: 'select', options: ['default', 'primary', 'success', 'danger', 'warning', 'info'] },
  },
  args: {
    open: true,
    variant: 'success',
    title: 'Invoice sent',
    message: 'INV-2026-004 was emailed to the customer.',
    dismissible: true,
    delay: 0,
    meta: null,
    actionLabel: null,
    closed: action('closed'),
    action: action('action'),
  },
  render: (args) => ({
    props: args,
    template: `<fpc-toast
            [open]="open"
            [variant]="variant"
            [title]="title"
            [message]="message"
            [dismissible]="dismissible"
            [delay]="delay"
            [meta]="meta"
            [actionLabel]="actionLabel"
            (closed)="closed()"
            (action)="action()"
        />`,
  }),
};

export default meta;

type Story = StoryObj<FpcToastComponent>;

export const Success: Story = {};

export const Danger: Story = {
  args: { variant: 'danger', title: 'Payment failed', message: 'The card was declined.' },
};

export const WithoutTitle: Story = { args: { title: null, variant: 'default' } };

export const AutoDismiss: Story = { args: { delay: 4000, title: 'Saved', message: 'Closes in 4 seconds.' } };

export const NotDismissible: Story = { args: { dismissible: false } };

export const WithAction: Story = {
  args: {
    variant: 'danger',
    title: 'Threat detected',
    message: '2 infected files on srv-web-01.',
    meta: '2×',
    actionLabel: 'Open',
  },
};
