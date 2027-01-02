import { ChangeDetectionStrategy, Component, computed, inject, input, LOCALE_ID } from '@angular/core';
import {
  FpcButtonGroupComponent,
  FpcKeyValueListComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
} from '@forepath/shared/frontend/ui-components';

import { imageFacts } from '../../labels/container-facts.labels';
import type { ContainerManagerImage } from '../../types/container-manager.types';
import { shortImageId } from '../../utils/container-resources.utils';
import { ContainerManagerTabStore } from '../container-manager-tab/container-manager-tab.store';
import { CopyButtonComponent } from '../copy-button/copy-button.component';
import { RemoveButtonComponent } from '../remove-button/remove-button.component';
import { ResourceRowListComponent } from '../resource-row-list/resource-row-list.component';

/** An image and the containers that run it. */
@Component({
  selector: 'decabill-container-image-details',
  imports: [
    FpcButtonGroupComponent,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    CopyButtonComponent,
    RemoveButtonComponent,
    ResourceRowListComponent,
  ],
  templateUrl: './image-details.component.html',
  styleUrl: './image-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImageDetailsComponent {
  protected readonly tab = inject(ContainerManagerTabStore);
  private readonly locale = inject(LOCALE_ID);

  readonly image = input.required<ContainerManagerImage>();

  protected readonly actionsLabel = $localize`:@@container-manager-resourceActionsAria:Resource actions`;
  protected readonly shortImageId = shortImageId;
  protected readonly facts = computed(() => imageFacts(this.image(), this.locale));
}
