export type SelectionToolbarProps = {
  count: number;
  onCopy(): void;
  onScreenshot(): void;
  reply?: { onPress: (() => void) | undefined };
  feedback?: { onPress: (() => void) | undefined };
};

export function SelectionToolbar(_: SelectionToolbarProps): null {
  return null;
}
