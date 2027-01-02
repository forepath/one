import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { FpcFormControlComponent } from '@forepath/shared/frontend/ui-components';

import { createTestSetting } from '../../testing/settings.testing';

import { SettingImageComponent } from './setting-image.component';

describe('SettingImageComponent', () => {
  const logo = 'data:image/png;base64,iVBORw0KGgo=';
  const create = (value: string) => {
    const fixture = TestBed.createComponent(SettingImageComponent);
    const edited = jest.fn();
    const refused = jest.fn();

    fixture.componentRef.setInput('setting', createTestSetting({ key: 'LOGO', type: 'image', maxLength: 64 }));
    fixture.componentRef.setInput('controlId', 'setting-LOGO');
    fixture.componentRef.setInput('value', value);
    fixture.componentInstance.edited.subscribe(edited);
    fixture.componentInstance.refused.subscribe(refused);
    fixture.detectChanges();

    return { fixture, edited, refused, element: fixture.nativeElement as HTMLElement };
  };
  const pick = async ({ fixture }: ReturnType<typeof create>, type: string, size = 4) => {
    const files = { item: () => new File(['x'.repeat(size)], 'logo', { type }) } as unknown as FileList;
    const control = fixture.debugElement.query(By.directive(FpcFormControlComponent));

    (control.componentInstance as FpcFormControlComponent).filesChange.emit(files);
    await new Promise((resolve) => setTimeout(resolve, 50));
  };

  it('shows the image and removes it', () => {
    const { element, edited } = create(logo);

    expect(element.querySelector('img')?.getAttribute('src')).toBe(logo);
    element.querySelector<HTMLButtonElement>('[data-testid="setting-image-remove-LOGO"] button')?.click();
    expect(edited).toHaveBeenCalledWith('');
  });

  it('only shows what is an image', () => {
    const { element } = create('https://example.com/logo.png');

    expect(element.querySelector('img')).toBeNull();
    expect(element.textContent).toContain('No image');
  });

  it('reads a file', async () => {
    const image = create('');

    await pick(image, 'image/png');

    expect(image.edited).toHaveBeenCalledWith('data:image/png;base64,eHh4eA==');
    expect(image.refused).not.toHaveBeenCalled();
  });

  it.each([
    ['image/gif', 4, 'PNG, JPEG, WebP or SVG'],
    ['image/png', 400, 'too large'],
  ])('refuses %s files with %s bytes', async (type, size, reason) => {
    const image = create('');

    await pick(image, type, size);

    expect(image.refused).toHaveBeenCalledWith(expect.stringContaining(reason));
    expect(image.edited).not.toHaveBeenCalled();
  });
});
