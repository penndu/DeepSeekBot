import type { DesignTheme } from '../design/theme';
import { edge, radius } from '../design/tokens';
import { iosMajor } from '../platform-version';

export function navigationSurface(theme: Pick<DesignTheme, 'layer'>) {
  if (iosMajor() >= 26) return {};
  return {
    borderRadius: radius.round,
    borderWidth: edge.hairline,
    borderColor: theme.layer.raised.edge,
    backgroundColor: theme.layer.raised.fill,
  };
}
