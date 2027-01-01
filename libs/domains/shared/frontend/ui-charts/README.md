# shared-frontend-ui-charts

Line, bar and donut charts with the same look everywhere. The library brings ApexCharts, so only pages that draw charts
load it. Colours and axes come from the chart theme in `ui-components`.

| Component         | For                                           | Data                   |
| ----------------- | --------------------------------------------- | ---------------------- |
| `fpc-line-chart`  | Development over time, filled or as lines     | `categories`, `series` |
| `fpc-bar-chart`   | Comparison, upright, stacked or horizontal    | `categories`, `series` |
| `fpc-donut-chart` | Shares of a whole                             | `slices`               |
| `fpc-empty-chart` | Place of a chart that is drawn in another way |                        |

Each chart reserves its height, shows a spinner for `loading` and draws an empty chart without data. `emptyText` says to
screen readers why it is empty. Values are counts unless `valueFormat` is given. `axisFormat` is a shorter format for the
axis.

```html
<fpc-line-chart [categories]="months" [series]="[{ name: 'Turnover', data: values }]" [valueFormat]="money" emptyText="No turnover" />
```
