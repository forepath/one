import { Component, NgModule } from '@angular/core';

/** Writes down what would be drawn: `CPU %: 2 of 100`. */
class TestChartComponent {}

/** `jest.mock('ng-apexcharts', () => jest.requireActual('../../testing/apexcharts.testing'))`. */
export class NgApexchartsModule {}

// Decorated by call: these only stand in for the charts, without files of their own.
Component({
  selector: 'apx-chart',
  template: '<i class="chart">{{ series[0].name }}: {{ series[0].data.length }} of {{ yaxis?.max }}</i>',
  inputs: [
    'series',
    'chart',
    'colors',
    'stroke',
    'fill',
    'dataLabels',
    'xaxis',
    'yaxis',
    'grid',
    'legend',
    'responsive',
    'tooltip',
    'plotOptions',
    'labels',
    'states',
  ],
})(TestChartComponent);
NgModule({ imports: [TestChartComponent], exports: [TestChartComponent] })(NgApexchartsModule);
