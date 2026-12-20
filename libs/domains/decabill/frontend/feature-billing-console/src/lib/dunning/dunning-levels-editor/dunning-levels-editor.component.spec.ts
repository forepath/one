import { TestBed } from '@angular/core/testing';
import { AdminDunningService, type DunningLevelsView } from '@forepath/decabill/frontend/data-access-billing-console';
import { of } from 'rxjs';

import { DunningLevelsEditorComponent } from './dunning-levels-editor.component';

const defaults: DunningLevelsView = {
  defaults: true,
  levels: [
    {
      level: 1,
      name: 'Payment reminder',
      daysAfterPrevious: 7,
      paymentDeadlineDays: 10,
      costReimbursement: 0,
      introText: 'Intro',
      closingText: null,
    },
    {
      level: 2,
      name: 'Dunning notice',
      daysAfterPrevious: 3,
      paymentDeadlineDays: 10,
      costReimbursement: 0,
      introText: null,
      closingText: null,
    },
  ],
};

describe('DunningLevelsEditorComponent', () => {
  let service: Record<string, jest.Mock>;
  let component: DunningLevelsEditorComponent;

  beforeEach(() => {
    service = {
      getLevels: jest.fn(() => of(defaults)),
      replaceLevels: jest.fn(() => of({ defaults: false, levels: defaults.levels })),
      resetLevels: jest.fn(() => of(defaults)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AdminDunningService, useValue: service }] });
    component = TestBed.runInInjectionContext(() => new DunningLevelsEditorComponent());
    component.ngOnInit();
  });

  it('loads the built-in levels and saves them with numbers (number inputs report strings)', () => {
    expect(component.defaults()).toBe(true);
    expect(component.levels()).toHaveLength(2);

    const [first, second] = component.levels();

    first.costReimbursement = '3';
    second.daysAfterPrevious = '5';
    second.costReimbursement = '2,50';
    component.save();

    expect(service['replaceLevels']).toHaveBeenCalledWith({
      levels: [
        {
          name: 'Payment reminder',
          daysAfterPrevious: 7,
          paymentDeadlineDays: 10,
          costReimbursement: 0,
          introText: 'Intro',
          closingText: null,
        },
        {
          name: 'Dunning notice',
          daysAfterPrevious: 5,
          paymentDeadlineDays: 10,
          costReimbursement: 2.5,
          introText: null,
          closingText: null,
        },
      ],
    });
    expect(component.defaults()).toBe(false);
  });

  it('rejects costs above the documented maximum and missing names', () => {
    component.levels()[1].costReimbursement = '6';
    component.save();
    expect(service['replaceLevels']).not.toHaveBeenCalled();
    expect(component.error()).toContain('level 2');

    component.levels()[1].costReimbursement = 0;
    component.levels()[0].name = ' ';
    expect(component.validate()).toBe('Level 1 needs a name.');
  });

  it('adds up to nine levels, keeps at least one and resets to the defaults', () => {
    for (let i = 0; i < 10; i++) component.addLevel();

    expect(component.levels()).toHaveLength(9);

    for (let i = 0; i < 10; i++) component.removeLevel(0);

    expect(component.levels()).toHaveLength(1);

    component.reset();
    expect(service['resetLevels']).toHaveBeenCalled();
    expect(component.levels()).toHaveLength(2);
  });

  it('edits the texts per language and sends only filled languages', () => {
    service['getLevels'].mockReturnValue(
      of({
        ...defaults,
        levels: [
          {
            ...defaults.levels[0],
            translations: { de: { name: 'Zahlungserinnerung', introText: null, closingText: null } },
          },
          defaults.levels[1],
        ],
      }),
    );
    component.load();

    const [first, second] = component.levels();

    expect(first.translations.de.name).toBe('Zahlungserinnerung');
    expect(first.translations.en.name).toBe('');
    expect(first.translationLanguage).toBe('en');

    component.selectTranslation(first, 'de');
    expect(first.translationLanguage).toBe('de');
    component.selectTranslation(first, 'fr');
    expect(first.translationLanguage).toBe('de');

    first.translations.de.closingText = '  Mit freundlichen Grüßen  ';
    first.translations.en.introText = '   ';
    second.translations.en.name = ' Second reminder ';
    component.save();

    const [sentFirst, sentSecond] = service['replaceLevels'].mock.calls[0][0].levels;

    expect(sentFirst.translations).toEqual({
      de: { name: 'Zahlungserinnerung', introText: null, closingText: 'Mit freundlichen Grüßen' },
    });
    expect(sentSecond.translations).toEqual({
      en: { name: 'Second reminder', introText: null, closingText: null },
    });
  });

  it('omits the translations of levels without language texts and labels the languages', () => {
    component.addLevel();
    component.levels()[2].name = 'Final notice';
    component.save();

    const sent = service['replaceLevels'].mock.calls[0][0].levels;

    expect(sent.every((level: object) => !('translations' in level))).toBe(true);
    expect(component.languageLabel('en')).toBe('English');
    expect(component.languageLabel('de')).toBe('German');
  });

  it('renders a language switch with the texts of the selected language per level', () => {
    const fixture = TestBed.createComponent(DunningLevelsEditorComponent);

    fixture.detectChanges();

    const section = fixture.nativeElement.querySelector('[data-testid="dunning-level-translations-1"]') as HTMLElement;

    expect(section).toBeTruthy();
    expect(section.textContent).toContain('English');
    expect(section.textContent).toContain('German');
    expect(section.querySelector('#dunningLevelNameen0')).toBeTruthy();
  });
});
