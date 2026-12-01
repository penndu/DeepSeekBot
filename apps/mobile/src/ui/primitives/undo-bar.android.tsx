import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { space } from '../design/tokens';
import { NativeSnackbar } from './native-snackbar.android';
import type { UndoBar as SharedUndoBar } from './undo-bar';

export type { UndoNotice } from './undo-bar';

export function UndoBar({ notice, bottom, onDone }: ComponentProps<typeof SharedUndoBar>) {
  if (notice === undefined) return null;
  return (
    <View
      key={notice.id}
      pointerEvents="box-none"
      style={{ position: 'absolute', left: space.x2, right: space.x2, bottom }}
    >
      <NativeSnackbar
        testID="undo-bar"
        message={notice.message}
        {...(notice.undo === undefined
          ? {}
          : {
              actionLabel: notice.undoLabel,
              onAction: () => {
                notice.undo?.();
                onDone(notice.id);
              },
            })}
      />
    </View>
  );
}
