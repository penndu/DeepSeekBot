import { RowIcon } from '../primitives/row-icon';
import { ChevronRightIcon, CopyIcon, ShareIcon } from '../shell/icons';
import type { MessageMenuAction } from './message-sheet';

export function MessageMenuIcon({
  action,
  color,
  size,
}: {
  action: MessageMenuAction;
  color: string;
  size: number;
}) {
  return action.key === 'feedback' ||
    action.key === 'select' ||
    action.key === 'download' ||
    action.key === 'attachments' ? (
    <RowIcon
      name={action.key === 'attachments' ? 'download' : action.key}
      color={color}
      size={size}
    />
  ) : action.key === 'open' ? (
    <ChevronRightIcon color={color} size={size} />
  ) : action.key === 'copy' || action.key === 'select-copy' ? (
    <CopyIcon color={color} size={size} />
  ) : (
    <ShareIcon color={color} size={size} />
  );
}
