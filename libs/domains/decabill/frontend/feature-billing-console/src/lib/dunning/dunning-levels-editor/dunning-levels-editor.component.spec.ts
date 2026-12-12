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
});
