import { bootstrapApplication } from '@angular/platform-browser';
import { loadRuntimeEnvironment } from '@forepath/forepath/frontend/util-configuration';

// eslint-disable-next-line @nx/enforce-module-boundaries
import { AppComponent } from '../../../decabill/frontend-billing-console/src/app/app.component';
// eslint-disable-next-line @nx/enforce-module-boundaries
import { appConfig, withRuntimeEnvironment } from '../../../decabill/frontend-billing-console/src/app/app.config';

loadRuntimeEnvironment().then((environment) => {
  bootstrapApplication(AppComponent, withRuntimeEnvironment(appConfig, environment)).catch((err) => console.error(err));
});
