/**
 * Readable labels for enum-valued agent config options (AG-19, D7): the selects show words instead of the raw values
 * (`manual`, `true`, `subagent`), and the empty option says that the inherited default applies.
 */
export function agentConfigDefaultOptionLabel(): string {
  return $localize`:@@opencode-optionDefault:Default (inherited)`;
}

export function agentConfigShareLabel(value: string): string {
  switch (value) {
    case 'manual':
      return $localize`:@@opencode-shareManual:Manual`;
    case 'auto':
      return $localize`:@@opencode-shareAuto:Automatic`;
    case 'disabled':
      return $localize`:@@opencode-shareDisabled:Disabled`;
    default:
      return value;
  }
}

export function agentConfigUpdateLabel(value: string): string {
  switch (value) {
    case 'true':
      return $localize`:@@opencode-updateAuto:Install automatically`;
    case 'false':
      return $localize`:@@opencode-updateOff:Off`;
    case 'notify':
      return $localize`:@@opencode-updateNotify:Notify only`;
    default:
      return value;
  }
}

export function agentConfigAgentModeLabel(value: string): string {
  switch (value) {
    case 'all':
      return $localize`:@@opencode-agentModeAll:Primary and subagent`;
    case 'primary':
      return $localize`:@@opencode-agentModePrimary:Primary only`;
    case 'subagent':
      return $localize`:@@opencode-agentModeSubagent:Subagent only`;
    default:
      return value;
  }
}
