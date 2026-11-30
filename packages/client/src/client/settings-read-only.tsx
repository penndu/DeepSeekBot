import { createContext, useContext } from 'react';

export const SettingsReadOnly = createContext(false);

export function useSettingsReadOnly(): boolean {
  return useContext(SettingsReadOnly);
}
