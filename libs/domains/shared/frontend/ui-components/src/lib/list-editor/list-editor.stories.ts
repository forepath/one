import type { Meta, StoryObj } from '@storybook/angular';
import { moduleMetadata } from '@storybook/angular';

import { FpcFormControlComponent } from '../form-control/form-control.component';
import { FpcFormFieldComponent } from '../form-field/form-field.component';

import { FpcListEditorComponent, FpcListEditorItemDirective } from './list-editor.component';

interface StoryRate {
  maxWeightKg: string;
  priceNet: string;
}

const rates: StoryRate[] = [
  { maxWeightKg: '2', priceNet: '4.90' },
  { maxWeightKg: '10', priceNet: '9.90' },
  { maxWeightKg: '', priceNet: '19.90' },
];
const meta: Meta<FpcListEditorComponent<StoryRate>> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** Any form section that configures a list of entries: shipping rates, environment variables, custom data, highlights, lines, rules. One pattern everywhere (2026-12-18):

- \`layout="rows"\`: one headerless bordered box, rows separated by lines, the row's fields followed by the outline-danger trash, and a full-width "+ Add ..." row closing the box (also when empty, under the empty state). No move buttons unless \`reorderable\`.
- \`layout="card"\`: a titled panel per entry, for entries with many fields.
- \`layout="inline"\`: one line per scalar (kept for compact nested lists).

**Data:** managed with \`[newItem]\` + \`[(items)]\`; controlled without \`newItem\` (\`(add)\` / \`(remove)\` / \`(move)\` only emit, the consumer replaces \`items\` with a new array).

**Pairs with:** \`fpc-form-field\` / \`fpc-form-control\` in the \`fpcListEditorItem\` row template, usually inside an \`fpc-item-card\`.`,
      },
    },
  },
  title: 'Forms/List Editor',
  component: FpcListEditorComponent,
  decorators: [
    moduleMetadata({
      imports: [FpcListEditorComponent, FpcListEditorItemDirective, FpcFormFieldComponent, FpcFormControlComponent],
    }),
  ],
  args: {
    items: rates,
    layout: 'rows',
    label: 'Rates',
    addLabel: 'Add rate',
    emptyText: 'No rates yet.',
    disabled: false,
  },
  render: (args) => ({
    props: {
      ...args,
      newRate: (): StoryRate => ({ maxWeightKg: '', priceNet: '' }),
    },
    template: `<div style="max-width: 40rem">
      <fpc-list-editor
        [layout]="layout"
        [label]="label"
        [addLabel]="addLabel"
        [emptyText]="emptyText"
        emptyIcon="truck"
        [disabled]="disabled"
        [newItem]="newRate"
        [(items)]="items"
      >
        <ng-template fpcListEditorItem [fpcListEditorItemOf]="items" let-rate let-i="index">
          <div class="row g-2">
            <div class="col-md-6">
              <fpc-form-field [forId]="'storyWeight' + i" label="Max. weight (kg)">
                <fpc-form-control [controlId]="'storyWeight' + i" inputType="number" placeholder="Any weight" [value]="rate.maxWeightKg" />
              </fpc-form-field>
            </div>
            <div class="col-md-6">
              <fpc-form-field [forId]="'storyPrice' + i" label="Price (net)">
                <fpc-form-control [controlId]="'storyPrice' + i" inputType="number" [value]="rate.priceNet" />
              </fpc-form-field>
            </div>
          </div>
        </ng-template>
      </fpc-list-editor>
    </div>`,
  }),
};

export default meta;

type Story = StoryObj<FpcListEditorComponent<StoryRate>>;

/** The standard: labelled fields per row, trash at the end, add row closing the box. */
export const Rows: Story = {};

/** Key / value pairs with placeholders instead of labels (custom data, environment variables). */
export const RowsKeyValue: Story = {
  args: {
    label: 'Custom data',
    addLabel: 'Add entry',
    emptyText: 'No custom data entries yet.',
  },
  render: (args) => ({
    props: {
      ...args,
      entries: [
        { key: 'crm-id', value: 'C-1042' },
        { key: 'segment', value: 'enterprise' },
      ],
      newEntry: () => ({ key: '', value: '' }),
    },
    template: `<div style="max-width: 40rem">
      <fpc-list-editor
        layout="rows"
        [label]="label"
        [addLabel]="addLabel"
        [emptyText]="emptyText"
        emptyIcon="database"
        [disabled]="disabled"
        [newItem]="newEntry"
        [(items)]="entries"
      >
        <ng-template fpcListEditorItem let-entry let-i="index">
          <div class="row g-2">
            <div class="col-md-4">
              <fpc-form-control [controlId]="'storyKey' + i" placeholder="Key" ariaLabel="Key" [value]="entry.key" />
            </div>
            <div class="col">
              <fpc-form-control [controlId]="'storyValue' + i" placeholder="Value" ariaLabel="Value" [value]="entry.value" />
            </div>
          </div>
        </ng-template>
      </fpc-list-editor>
    </div>`,
  }),
};

/** No entries: the empty state sits above the add row, inside the same box. */
export const RowsEmpty: Story = { args: { items: [] } };

/** Read only: no add row and no remove buttons. */
export const RowsDisabled: Story = { args: { disabled: true } };

/** Titled panel per entry (many fields per entry). */
export const Card: Story = { args: { layout: 'card' } };

/** One line per entry (compact nested lists). */
export const Inline: Story = { args: { layout: 'inline' } };
