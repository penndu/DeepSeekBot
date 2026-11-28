import * as stylex from '@stylexjs/stylex';
import { useState, type ReactElement } from 'react';
import type { HostColorId } from '@botharness/host-client/ui/design/host-look';
import {
  folderColor,
  folderLookColor,
  folderLookSymbol,
  folderMonogram,
} from '@botharness/host-client/ui/design/folder-look';
import type { HostSessionFolderLook } from '@botharness/host-protocol/host-sessions';
import { Icon } from './ds/icon.js';
import { dimension } from './ds/dimensions.stylex.js';
import { color, radius, text } from './ds/tokens.stylex.js';
import { useHostImageState } from './host-image.js';
import { HOST_SYMBOL_GLYPHS, useHostTile } from './host-looks.js';

const GLYPH_SHARE = 0.58;
const FAVICON_SHARE = 0.62;
const BOX = { md: 28, sm: 18 } as const;

const styles = stylex.create({
  badge: {
    display: 'inline-flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    fontWeight: text.strong,
    lineHeight: 1,
    whiteSpace: 'nowrap',
  },
  md: {
    width: dimension.folderBadge,
    height: dimension.folderBadge,
    borderRadius: radius.md,
    fontSize: text.metaSize,
  },
  sm: {
    width: dimension.folderBadgeSmall,
    height: dimension.folderBadgeSmall,
    borderRadius: radius.sm,
    fontSize: text.metaSize,
  },
  tile: (fill: string, ink: string) => ({ backgroundColor: fill, color: ink }),
  favicon: { backgroundColor: color.modal },
  image: (side: number) => ({ width: side, height: side, objectFit: 'contain' }),
});

export function SessionFolderBadge({
  name,
  look,
  color: assigned,
  size = 'md',
}: {
  name: string;
  look?: HostSessionFolderLook | undefined;
  color?: HostColorId | undefined;
  size?: keyof typeof BOX;
}): ReactElement {
  const chosenColor = folderLookColor(look);
  const tile = useHostTile(chosenColor ?? assigned ?? folderColor(name));
  const chosen = look?.icon !== undefined || chosenColor !== undefined;
  const image = useHostImageState(
    chosen || look?.favicon === undefined ? undefined : `.${look.favicon}`,
  );
  const [broken, setBroken] = useState<string>();
  const favicon = image.failed || image.src === broken ? undefined : image.src;
  const symbol = folderLookSymbol(look);
  const emoji = look?.icon?.kind === 'emoji' ? look.icon.emoji : undefined;
  const monogram = folderMonogram(name);
  return (
    <span
      aria-hidden="true"
      data-folder-badge={name}
      {...stylex.props(
        styles.badge,
        styles[size],
        favicon === undefined ? styles.tile(tile.fill, tile.ink) : styles.favicon,
      )}
    >
      {favicon !== undefined ? (
        <img
          src={favicon}
          alt=""
          data-folder-favicon=""
          onError={() => setBroken(favicon)}
          {...stylex.props(styles.image(Math.round(BOX[size] * FAVICON_SHARE)))}
        />
      ) : symbol !== undefined ? (
        <Icon name={HOST_SYMBOL_GLYPHS[symbol]} size={Math.round(BOX[size] * GLYPH_SHARE)} />
      ) : emoji !== undefined ? (
        emoji
      ) : size === 'sm' ? (
        [...monogram][0]
      ) : (
        monogram
      )}
    </span>
  );
}
