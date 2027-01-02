import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { SettingStateView } from '@forepath/settings-api';
import { FpcButtonComponent, FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { DEFAULT_IMAGE_MAX_LENGTH, IMAGE_MIME_TYPES } from '../../constants/settings.constants';

/** Shows and replaces an image. The server checks the file again. */
@Component({
  selector: 'shared-setting-image',
  imports: [FpcButtonComponent, FpcFormControlComponent],
  templateUrl: './setting-image.component.html',
  styleUrl: './setting-image.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingImageComponent {
  readonly setting = input.required<SettingStateView>();
  readonly controlId = input.required<string>();
  readonly value = input.required<string>();
  /** The image as data URI, or nothing to remove it. */
  readonly edited = output<string>();
  /** Why a file cannot be used. */
  readonly refused = output<string>();

  protected readonly accept = IMAGE_MIME_TYPES.join(',');
  protected readonly preview = computed(() => (this.value().startsWith('data:image/') ? this.value() : null));

  protected pickFile(files: FileList | null): void {
    const file = files?.item(0);

    if (!file) return;

    if (!IMAGE_MIME_TYPES.includes(file.type)) {
      this.refused.emit($localize`:@@featureSettings-imageUnsupported:Choose a PNG, JPEG, WebP or SVG image.`);

      return;
    }

    const reader = new FileReader();

    reader.onload = () => this.useImage(String(reader.result));
    reader.onerror = () =>
      this.refused.emit($localize`:@@featureSettings-imageUnreadable:The image could not be read.`);
    reader.readAsDataURL(file);
  }

  private useImage(dataUri: string): void {
    const maxLength = this.setting().maxLength ?? DEFAULT_IMAGE_MAX_LENGTH;

    if (dataUri.length <= maxLength) {
      this.edited.emit(dataUri);

      return;
    }

    const maxKilobytes = Math.floor((maxLength * 3) / 4 / 1024);

    this.refused.emit(
      $localize`:@@featureSettings-imageTooLarge:The image is too large (at most about ${maxKilobytes}:maxKilobytes: KB).`,
    );
  }
}
