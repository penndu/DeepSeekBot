import { useState } from 'react';

import {
  hostSections,
  settleHostPlaces,
  type HostDrawerRow,
  type HostPlaces,
} from './host-drawer-model';

export function useHostSections(rows: readonly HostDrawerRow[]) {
  const [places, setPlaces] = useState<HostPlaces>({});
  const settled = settleHostPlaces(places, rows);
  if (settled !== places) setPlaces(settled);
  const sections = hostSections(rows, settled);
  return { ...sections, split: sections.offline.length > 0 };
}
