const observableCallbacks = new Map<string, (observer: { observe: jest.Mock }) => void>();
const counterAdd = jest.fn();
const histogramRecord = jest.fn();

jest.mock('@opentelemetry/api', () => ({
  metrics: {
    getMeter: jest.fn((meterName: string) => ({
      createCounter: jest.fn(() => ({ add: counterAdd })),
      createHistogram: jest.fn(() => ({ record: histogramRecord })),
      createObservableGauge: jest.fn((gaugeName: string) => ({
        addCallback: (callback: (observer: { observe: jest.Mock }) => void) => {
          observableCallbacks.set(`${meterName}:${gaugeName}`, callback);
        },
      })),
    })),
  },
}));

import { clearGauge, getGaugeSeries, incrementCounter, recordHistogram, setGauge } from './otel-meters';

function observe(meterName: string, gaugeName: string): Array<[number, Record<string, string>]> {
  const observer = { observe: jest.fn() };

  observableCallbacks.get(`${meterName}:${gaugeName}`)?.(observer);

  return observer.observe.mock.calls as Array<[number, Record<string, string>]>;
}

describe('otel-meters', () => {
  it('increments counters and records histograms with attributes', () => {
    incrementCounter('m', 'c', { a: '1' });
    recordHistogram('m', 'h', 12, { a: '1' });

    expect(counterAdd).toHaveBeenCalledWith(1, { a: '1' });
    expect(histogramRecord).toHaveBeenCalledWith(12, { a: '1' });
  });

  it('exports every gauge series and clears all or exactly one series', () => {
    setGauge('m', 'g', 1, { type: 'a' });
    setGauge('m', 'g', 2, { type: 'b' });
    setGauge('m', 'g:other', 3, { type: 'a' });

    expect(observe('m', 'g')).toEqual([
      [1, { type: 'a' }],
      [2, { type: 'b' }],
    ]);

    expect(clearGauge('m', 'g', { type: 'a' })).toBe(1);
    expect(getGaugeSeries('m', 'g')).toEqual([{ value: 2, attrs: { type: 'b' } }]);

    expect(clearGauge('m', 'g')).toBe(1);
    expect(observe('m', 'g')).toEqual([]);
    // A gauge whose name shares the prefix is untouched.
    expect(getGaugeSeries('m', 'g:other')).toEqual([{ value: 3, attrs: { type: 'a' } }]);

    setGauge('m', 'g', 5, { type: 'c' });
    expect(observe('m', 'g')).toEqual([[5, { type: 'c' }]]);
  });

  it('returns 0 when clearing unknown series', () => {
    expect(clearGauge('m', 'missing')).toBe(0);
    expect(clearGauge('m', 'missing', { a: 'b' })).toBe(0);
  });
});
