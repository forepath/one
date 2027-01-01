import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcStepGaugeComponent } from './step-gauge.component';

const meta: Meta<FpcStepGaugeComponent> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** Ratings in a few named steps, with the reasons next to the gauge.

**When not to:** Percentages and quotas: use \`fpc-progress-ring\`. Steps of a process: use \`fpc-stepper\`.

Colours follow the brand through \`--bs-<tone>\`; switch **Color set** and **Theme** in the toolbar.`,
      },
    },
  },

  title: 'Feedback/Step Gauge',
  component: FpcStepGaugeComponent,
  decorators: [moduleMetadata({ imports: [FpcStepGaugeComponent] })],
  argTypes: {
    tone: {
      control: 'select',
      options: ['neutral', 'success', 'warning', 'danger', 'info'],
    },
  },
  args: {
    steps: 4,
    step: 3,
    stepLabel: 'Good',
    label: 'Your account',
    tone: 'success',
    loading: false,
    size: 176,
  },
  render: (args) => ({
    props: args,
    template: `<fpc-step-gauge
            [steps]="steps"
            [step]="step"
            [stepLabel]="stepLabel"
            [label]="label"
            [tone]="tone"
            [loading]="loading"
            [size]="size"
        />`,
  }),
};

export default meta;

type Story = StoryObj<FpcStepGaugeComponent>;

export const Default: Story = {};

export const Steps: Story = {
  render: () => ({
    template: `<div class="d-flex flex-wrap gap-4 align-items-end">
      <fpc-step-gauge [step]="1" tone="danger" stepLabel="Action needed" label="Account" />
      <fpc-step-gauge [step]="2" tone="warning" stepLabel="Needs attention" label="Account" />
      <fpc-step-gauge [step]="3" tone="success" stepLabel="Good" label="Account" />
      <fpc-step-gauge [step]="4" tone="success" stepLabel="Very good" label="Account" />
    </div>`,
  }),
};

export const Loading: Story = { args: { loading: true } };
