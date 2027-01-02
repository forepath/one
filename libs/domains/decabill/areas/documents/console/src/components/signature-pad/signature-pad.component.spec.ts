import { type ComponentFixture, TestBed } from '@angular/core/testing';

import { exportTrimmedPng } from '../../utils/signature-image.utils';

import { SignaturePadComponent } from './signature-pad.component';

jest.mock('../../utils/signature-image.utils', () => ({
  exportTrimmedPng: jest.fn(() => 'data:image/png;base64,AAAA'),
}));

describe('SignaturePadComponent', () => {
  const context = {
    clearRect: jest.fn(),
    beginPath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    stroke: jest.fn(),
    fillText: jest.fn(),
    drawImage: jest.fn(),
  };
  let fixture: ComponentFixture<SignaturePadComponent>;
  let pad: SignaturePadComponent;
  let images: (string | null)[];
  const pointer = (clientX: number): PointerEvent =>
    ({ clientX, clientY: 5, pointerId: 1, pressure: 0, preventDefault: jest.fn() }) as unknown as PointerEvent;
  const upload = (file?: Partial<File>): Promise<void> =>
    pad.onUpload({ target: { files: file ? [file] : [] } } as unknown as Event);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never);
    fixture = TestBed.createComponent(SignaturePadComponent);
    fixture.componentRef.setInput('defaultName', 'Jane');
    fixture.detectChanges();
    pad = fixture.componentInstance;
    images = [];
    pad.imageChange.subscribe((image) => images.push(image));
  });

  afterEach(() => jest.restoreAllMocks());

  it('hands over what was drawn when the pen is lifted', () => {
    pad.onPointerMove(pointer(1));
    expect(context.stroke).not.toHaveBeenCalled();

    pad.onPointerDown(pointer(1));
    pad.onPointerMove(pointer(9));
    expect(images).toEqual([]);
    pad.onPointerUp();
    pad.onPointerUp();

    expect(context.stroke).toHaveBeenCalledTimes(1);
    expect(pad.hasInk()).toBe(true);
    expect(exportTrimmedPng).toHaveBeenCalledTimes(1);
    expect(images).toEqual(['data:image/png;base64,AAAA']);
  });

  it('forgets the signature when it is cleared or entered in another way', () => {
    pad.clear();
    pad.setMode('upload');
    expect(pad.mode()).toBe('upload');
    expect(images).toEqual([null, null]);
  });

  it('starts with the known name and writes it', () => {
    expect(pad.typedName()).toBe('Jane');
    pad.setMode('type');
    fixture.detectChanges();
    images.length = 0;
    pad.onTypedNameChange('Jane Doe');
    pad.onTypedNameChange(' ');
    expect(context.fillText).toHaveBeenCalledWith('Jane Doe', 16, expect.any(Number), expect.any(Number));
    expect(images).toEqual(['data:image/png;base64,AAAA', null]);
  });

  it('only takes images of up to 5 MB', async () => {
    await upload();
    expect(pad.uploadError()).toBe(false);
    await upload({ type: 'image/gif', size: 1 });
    expect(pad.uploadError()).toBe(true);
    await upload({ type: 'image/png', size: 6 * 1024 * 1024 });
    expect(pad.uploadError()).toBe(true);
    expect(images).toEqual([]);
  });
});
