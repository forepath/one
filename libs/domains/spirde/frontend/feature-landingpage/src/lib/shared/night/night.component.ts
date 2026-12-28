import { ChangeDetectionStrategy, Component } from '@angular/core';

/** One night with an example schedule: what the platform does until the customer looks at it. */
@Component({
  selector: 'framework-spirde-night',
  standalone: true,
  imports: [],
  templateUrl: './night.component.html',
  styleUrl: './night.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpirdeNightComponent {
  readonly night = [
    {
      time: '01:00',
      icon: 'cloud-arrow-up',
      title: $localize`:@@featureSpirde-home-night-backup:Backup`,
      text: $localize`:@@featureSpirde-home-night-backup-text:With backups switched on, an encrypted copy goes to your storage.`,
    },
    {
      time: '02:00',
      icon: 'shield-check',
      title: $localize`:@@featureSpirde-home-night-scan:Virus scan`,
      text: $localize`:@@featureSpirde-home-night-scan-text:The files on your server are checked. Findings can go into quarantine.`,
    },
    {
      time: '03:00',
      icon: 'arrow-repeat',
      title: $localize`:@@featureSpirde-home-night-updates:Security updates`,
      text: $localize`:@@featureSpirde-home-night-updates-text:Known gaps are closed before the working day starts.`,
    },
    {
      time: '04:00',
      icon: 'receipt',
      title: $localize`:@@featureSpirde-home-night-invoice:Invoice`,
      text: $localize`:@@featureSpirde-home-night-invoice-text:If one is due, it is created and sent. Nobody has to type anything.`,
    },
    {
      time: '08:00',
      icon: 'cup-hot',
      title: $localize`:@@featureSpirde-home-night-you:You`,
      text: $localize`:@@featureSpirde-home-night-you-text:You see what happened in the portal. If something needs a decision, you have a message.`,
    },
  ];
}
