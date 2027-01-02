import type { EventEmail } from '@forepath/shared/backend/util-contributors';

/**
 * An install, an update or another change of an application failed, or one that ran has a problem. Names only, never
 * values, secrets or output of the server. `operationText` is the key of the text that names the change.
 */
export const APP_INSTALLATION_FAILED_EMAIL: EventEmail = {
  template: 'app-installation-failed',
  routing: 'service',
  html: `{{#> email-layout}}
<h1 class="email-title">{{t "email.appInstallationFailed.title"}}</h1>
<p>
  {{#if greetingFallback}}{{t "email.common.greetingFallback"}}{{else}}{{t "email.common.greeting"
  name=recipientName}}{{/if}}
</p>
<p>
  {{#if hasProblem}}{{t "email.appInstallationFailed.bodyProblem" installationName=installationName
  serviceName=serviceName}}{{else}}{{t "email.appInstallationFailed.body" operation=(t operationText) appTitle=appTitle
  installationName=installationName serviceName=serviceName}}{{/if}}
</p>
<p>
  {{#if hasProblem}}{{t "email.appInstallationFailed.actionProblem"}}{{else if inSwarm}}{{t
  "email.appInstallationFailed.actionSwarm"}}{{else}}{{t "email.appInstallationFailed.action"}}{{/if}}
</p>
{{/email-layout}}
`,
  text: `{{#if greetingFallback}}{{{t "email.common.greetingFallback"}}}{{else}}{{{t "email.common.greeting" name=recipientName}}}{{/if}}

{{#if hasProblem}}{{{t "email.appInstallationFailed.bodyProblem" installationName=installationName serviceName=serviceName}}}{{else}}{{{t "email.appInstallationFailed.body" operation=(t operationText) appTitle=appTitle installationName=installationName serviceName=serviceName}}}{{/if}}

{{#if hasProblem}}{{{t "email.appInstallationFailed.actionProblem"}}}{{else if inSwarm}}{{{t "email.appInstallationFailed.actionSwarm"}}}{{else}}{{{t "email.appInstallationFailed.action"}}}{{/if}}
`,
  messages: {
    en: {
      'email.appInstallationFailed.subject': 'Application problem: {installationName}',
      'email.appInstallationFailed.title': 'An application needs your attention',
      'email.appInstallationFailed.body':
        'The {operation} of {appTitle} ({installationName}) on {serviceName} did not complete. A failed update keeps the previous version running.',
      'email.appInstallationFailed.action':
        'Open the Applications tab of the service to see what went wrong, then retry or change the settings.',
      'email.appInstallationFailed.actionSwarm':
        'Open the Applications tab of the swarm to see what went wrong, then retry or change the settings.',
      'email.appInstallationFailed.bodyProblem':
        'Applications in the swarm {serviceName} have a problem at the moment: {installationName}',
      'email.appInstallationFailed.actionProblem':
        'The Applications tab of the swarm shows the reason. The applications continue on their own once it is resolved, for example when a server is back.',
      'email.appInstallationFailed.operation.install': 'installation',
      'email.appInstallationFailed.operation.update': 'update',
      'email.appInstallationFailed.operation.reconfigure': 'settings change',
      'email.appInstallationFailed.operation.redeploy': 'redeployment',
      'email.appInstallationFailed.operation.uninstall': 'removal',
    },
    de: {
      'email.appInstallationFailed.subject': 'Problem mit einer Anwendung: {installationName}',
      'email.appInstallationFailed.title': 'Eine Anwendung braucht Ihre Aufmerksamkeit',
      'email.appInstallationFailed.body':
        'Der Vorgang {operation} von {appTitle} ({installationName}) auf {serviceName} wurde nicht abgeschlossen. Nach einem fehlgeschlagenen Update läuft die vorherige Version weiter.',
      'email.appInstallationFailed.action':
        'Im Tab Anwendungen des Dienstes sehen Sie, was nicht geklappt hat. Wiederholen Sie den Vorgang oder ändern Sie die Einstellungen.',
      'email.appInstallationFailed.actionSwarm':
        'Im Tab Anwendungen des Swarms sehen Sie, was nicht geklappt hat. Wiederholen Sie den Vorgang oder ändern Sie die Einstellungen.',
      'email.appInstallationFailed.bodyProblem':
        'Anwendungen im Swarm {serviceName} haben zurzeit ein Problem: {installationName}',
      'email.appInstallationFailed.actionProblem':
        'Den Grund sehen Sie im Tab Anwendungen des Swarms. Ist er behoben, zum Beispiel weil ein Server wieder da ist, laufen die Anwendungen von selbst weiter.',
      'email.appInstallationFailed.operation.install': 'Installation',
      'email.appInstallationFailed.operation.update': 'Aktualisierung',
      'email.appInstallationFailed.operation.reconfigure': 'Änderung der Einstellungen',
      'email.appInstallationFailed.operation.redeploy': 'Neubereitstellung',
      'email.appInstallationFailed.operation.uninstall': 'Entfernung',
    },
  },
};

export const APP_OPERATION_TEXT_PREFIX = 'email.appInstallationFailed.operation';
