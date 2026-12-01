import { useDesignTheme } from '../design/theme';

export function useComposerOutline(): string | undefined {
  return useDesignTheme().layer.raised.divider;
}
