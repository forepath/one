import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcCheckPickerComponent,
  type FpcCheckPickerItem,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcLabelComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';

import type { BackupPlanForm, BackupContainerHandling } from '../../types/backup-forms.types';
import type { BackupContentOptions, BackupServiceOverview } from '../../types/backup-manager.types';
import { pickerItems } from '../../utils/backup-plan-form.utils';

/** What a plan backs up, and what happens to containers meanwhile. The fields write into the form of the dialog. */
@Component({
  selector: 'decabill-backup-plan-contents',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcCheckPickerComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcLabelComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
  ],
  templateUrl: './backup-plan-contents.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class BackupPlanContentsComponent {
  readonly form = input.required<BackupPlanForm>();
  readonly overview = input.required<BackupServiceOverview>();
  readonly options = input<BackupContentOptions | null>(null);

  readonly t = {
    contents: $localize`:@@backup-manager-contents:Contents`,
    whatLabel: $localize`:@@backup-manager-what:What to back up`,
    entireServer: $localize`:@@backup-manager-scopeServer:Entire server`,
    selection: $localize`:@@backup-manager-selection:Selected contents`,
    paths: $localize`:@@backup-manager-folders:Folders`,
    addPath: $localize`:@@backup-manager-addFolder:Add folder`,
    noPaths: $localize`:@@backup-manager-noFolders:No folders selected.`,
    excludes: $localize`:@@backup-manager-excludes:Leave out`,
    addExclude: $localize`:@@backup-manager-addExclude:Add entry`,
    noExcludes: $localize`:@@backup-manager-noExcludes:Nothing is left out.`,
    applications: $localize`:@@backup-manager-applications:Applications`,
    noApplications: $localize`:@@backup-manager-noApplications:No applications installed.`,
    projects: $localize`:@@backup-manager-projects:Compose projects`,
    noProjects: $localize`:@@backup-manager-noProjects:No Compose projects on this server.`,
    volumes: $localize`:@@backup-manager-volumes:Docker volumes`,
    noVolumes: $localize`:@@backup-manager-noVolumes:No Docker volumes on this server.`,
    optionsUnavailable: $localize`:@@backup-manager-optionsUnavailable:Projects and volumes cannot be read from the server right now.`,
    containers: $localize`:@@backup-manager-containers:Containers during the copy`,
    containersRun: $localize`:@@backup-manager-containersRun:Keep running`,
    containersPause: $localize`:@@backup-manager-containersPause:Pause containers for a consistent copy`,
    containersStop: $localize`:@@backup-manager-containersStop:Stop until everything is uploaded`,
    maxPause: $localize`:@@backup-manager-maxPause:Longest pause (seconds)`,
  };
  /** Explains the chosen handling of containers. */
  readonly containerHints: Record<BackupContainerHandling, string> = {
    run: $localize`:@@backup-manager-containersRunHint:Databases are exported while they run. Other files that change during the copy may not match each other.`,
    pause: $localize`:@@backup-manager-containersPauseHint:Containers stand still for a moment, usually seconds. The copy is like the state after a power cut; the database exports remain the main backup of databases. Needs free disk space for a second copy of the data.`,
    stop: $localize`:@@backup-manager-containersStopHint:Containers are not available until the backup is uploaded. Services of a Docker swarm keep running.`,
  };

  readonly newRow = (): { value: string } => ({ value: '' });
  readonly rowLabel = (row: { value: string }, index: number): string => row.value || `#${index + 1}`;

  projectItems(): FpcCheckPickerItem[] {
    const own = new Set((this.options()?.applications ?? []).map((app) => app.project));

    return pickerItems(
      // Projects of the Application Store are chosen as applications.
      (this.options()?.projects ?? [])
        .filter((project) => !own.has(project.name))
        .map((project) => ({ id: project.name, label: project.name })),
      this.form().projects,
    );
  }

  volumeItems(): FpcCheckPickerItem[] {
    return pickerItems(
      (this.options()?.volumes ?? []).map((volume) => ({ id: volume.name, label: volume.name })),
      this.form().volumes,
    );
  }

  applicationItems(): FpcCheckPickerItem[] {
    return pickerItems(
      (this.options()?.applications ?? []).map((app) => ({ id: app.id, label: app.name })),
      this.form().applications,
    );
  }
}
