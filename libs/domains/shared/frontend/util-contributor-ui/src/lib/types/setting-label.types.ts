/** Words of one setting on the settings page. */
export interface SettingLabel {
  title: string;
  description?: string;
  /** Display text of an `enum` option (e.g. `USD US Dollar`); defaults to the option value. */
  optionLabel?: (option: string) => string;
}
