import { creditorNumberLabel, debtorNumberLabel } from './datev-number.labels';

it.each([debtorNumberLabel, creditorNumberLabel])('shows a number, or that there is none yet', (label) => {
  expect([label(10001), label(0), label(null), label(undefined)]).toEqual([
    '10001',
    '0',
    'Not assigned yet',
    'Not assigned yet',
  ]);
});
