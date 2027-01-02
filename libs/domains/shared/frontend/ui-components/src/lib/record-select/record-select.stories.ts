import type { Meta, StoryObj } from '@storybook/angular';
import { delay, NEVER, of } from 'rxjs';

import { FpcRecordSelectComponent } from './record-select.component';
import type { FpcRecordSource } from './record-select.types';

interface Customer {
  id: string;
  name: string;
  city: string;
}

const CUSTOMERS: Customer[] = [
  { id: '1', name: 'Anna Berger', city: 'Bonn' },
  { id: '2', name: 'Muster GmbH', city: 'Hamburg' },
  { id: '3', name: 'Nordwind AG', city: 'Kiel' },
];
const SOURCE: FpcRecordSource<Customer> = {
  search: (term) =>
    of(CUSTOMERS.filter(({ name }) => name.toLowerCase().includes(term.toLowerCase()))).pipe(delay(400)),
  id: ({ id }) => id,
  label: ({ name }) => name,
  detail: ({ city }) => city,
};
const meta: Meta<FpcRecordSelectComponent<Customer>> = {
  parameters: {
    docs: {
      description: {
        component: `**When to use:** choosing one record that is found by searching, such as a customer.

**Instead of:** an own \`fpc-typeahead-select\` with loading, searching and a chip.`,
      },
    },
  },
  title: 'Forms/Record Select',
  component: FpcRecordSelectComponent,
  args: {
    source: SOURCE,
    known: CUSTOMERS,
    inputId: 'story-record-select',
    placeholder: 'Search customers',
    emptyText: 'No customers found.',
    value: null,
    disabled: false,
    required: false,
  },
};

export default meta;
type Story = StoryObj<FpcRecordSelectComponent<Customer>>;

export const Default: Story = {};
export const Chosen: Story = { args: { value: '2' } };
export const Disabled: Story = { args: { disabled: true } };
export const ChosenAndDisabled: Story = { args: { value: '2', disabled: true } };
export const KeepsSearching: Story = { args: { source: { ...SOURCE, search: () => NEVER } } };
export const FindsNothing: Story = { args: { source: { ...SOURCE, search: () => of([]) } } };
