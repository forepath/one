import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { OPERATING_SYSTEMS } from './operating-systems.data';

/**
 * Row of the Linux images a server can start from, with their marks, embedded in the text colour. With `caption` the first cell
 * says what the row shows (strip in a `landing-logo-section`); without it, put the row below a text that does.
 */
@Component({
  selector: 'framework-spirde-operating-systems',
  standalone: true,
  templateUrl: './operating-systems.component.html',
  styleUrl: './operating-systems.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeOperatingSystemsComponent {
  readonly caption = input(false);

  protected readonly systems = OPERATING_SYSTEMS;
}
