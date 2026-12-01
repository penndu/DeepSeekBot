import { profileTabPaths, profileTabSymbols } from '../design/profile-tab-icons';
import type { IconTabOption } from '../primitives/icon-tabs';
import {
  ClockIcon,
  FolderIcon,
  MembersIcon,
  MemoryIcon,
  MentionIcon,
  SettingsIcon,
  WorkIcon,
} from '../shell/icons';
import { t } from '../strings';
import type { ProfileTab } from './profile-tabs';

const TAB_GLYPHS: Record<ProfileTab, typeof WorkIcon> = {
  work: WorkIcon,
  memory: MemoryIcon,
  files: FolderIcon,
  routines: ClockIcon,
  settings: SettingsIcon,
  members: MembersIcon,
  bots: MentionIcon,
};

export function profileTabOptions(tabs: readonly ProfileTab[]): IconTabOption<ProfileTab>[] {
  return tabs.map((tab) => {
    const Glyph = TAB_GLYPHS[tab];
    return {
      value: tab,
      label: t.profileTabs[tab],
      symbol: profileTabSymbols[tab],
      path: profileTabPaths[tab],
      glyph: (color, size) => <Glyph color={color} size={size} />,
    };
  });
}
