export const DESKTOP_ZOOM_THEMES = {
  '0.2.2-rc.2': 'desktop-theme-0.2.2-rc.2',
  '0.2.1-rc.2': 'desktop-theme',
  '0.2.2-rc.1': 'desktop-theme-0.2.2-rc.1',
  '0.2.2-rc.5': 'desktop-theme-0.2.2-rc.5',
};

export function desktopZoomThemeForVersion(version) {
  if (version && Object.hasOwn(DESKTOP_ZOOM_THEMES, version)) return DESKTOP_ZOOM_THEMES[version];
}
