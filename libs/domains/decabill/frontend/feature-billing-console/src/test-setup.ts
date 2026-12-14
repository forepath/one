import '@angular/localize/init';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';

setupZoneTestEnv();

// Monaco ships as an AMD bundle Jest cannot load; specs that reach it through imports (routes, contributor tabs) get a
// minimal stand-in. Editor behaviour itself is not unit-tested.
jest.mock('monaco-editor', () => ({ editor: { setModelLanguage: jest.fn() } }));
