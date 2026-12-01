import * as stylex from '@stylexjs/stylex';
import { useContext } from 'react';
import { createPortal } from 'react-dom';

import type { TurnTargetCatalog } from '@botharness/host-client/turn-target';

import type { SessionGoal, SessionTodo, SessionTranscript } from './bridge.js';
import { space } from './ds/tokens.stylex.js';
import type { BotHarnessTranslate } from './locale.js';
import { SessionHeaderSlot } from './session-header-slot.js';
import { SessionAccountChip, sessionTargetChipData } from './session-target-chip.js';
import { SessionProgressChips } from './session-progress-view.js';

const styles = stylex.create({
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.x2,
    paddingInline: space.x4,
    paddingBottom: space.x3,
  },
});

export function SessionDetailHeaderChips({
  transcript,
  catalog,
  goal,
  todos,
  open,
  toggle,
  t,
}: {
  transcript: Pick<SessionTranscript, 'currentTarget' | 'engine'> | undefined;
  catalog: TurnTargetCatalog;
  goal: SessionGoal | undefined;
  todos: SessionTodo[] | undefined;
  open: 'goal' | 'todos' | undefined;
  toggle(key: 'goal' | 'todos'): void;
  t: BotHarnessTranslate;
}) {
  const slot = useContext(SessionHeaderSlot);
  const target = transcript?.currentTarget;
  const engine = transcript?.engine;
  const account = sessionTargetChipData({ target, engine, t }).accountTitle;
  if (goal === undefined && todos === undefined && account === undefined) return null;
  const chips = (
    <>
      <SessionAccountChip target={target} engine={engine} catalog={catalog} t={t} />
      <SessionProgressChips goal={goal} todos={todos} open={open} toggle={toggle} t={t} />
    </>
  );
  return slot === null ? (
    <div {...stylex.props(styles.chips)}>{chips}</div>
  ) : (
    createPortal(chips, slot)
  );
}
