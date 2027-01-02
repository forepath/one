import { bootstrapApplication } from '@angular/platform-browser';
import { loadRuntimeEnvironment } from '@forepath/decabill/frontend/util-configuration';

import { AppComponent } from './app/app.component';
import { appConfig, withRuntimeEnvironment } from './app/app.config';

loadRuntimeEnvironment().then((environment) => {
  bootstrapApplication(AppComponent, withRuntimeEnvironment(appConfig, environment)).catch((err) => console.error(err));
});
