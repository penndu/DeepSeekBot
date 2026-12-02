import { useMemo, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance } from 'react-native';

import { ApprovalCard, approvalCategory, type ApprovalCardPort } from './chat/approval-card';
import type { ApprovalPresetPort } from './chat/approval-preset';
import { QuestionCard, type QuestionCardPort } from './chat/question-card';
import type { RequestAsker } from './chat/request-mark';
import { REVEAL_TOP, RevealContext, type RevealTarget } from './chat/reveal-context';
import { space } from './design/tokens';
import { KeyboardFormScroll } from './primitives/keyboard-form';

export type ApprovalPort = ApprovalCardPort;
export type QuestionPort = QuestionCardPort;

function titledApprovalPort(port: ApprovalPort, onTitle: (title: string) => void): ApprovalPort {
  return {
    ...port,
    load: async () => {
      const request = await port.load();
      onTitle(approvalCategory(request));
      return request;
    },
  };
}

function useRound(listed: boolean, handled: boolean): number {
  const [seen, setSeen] = useState({ listed, round: 0 });
  if (seen.listed === listed) return seen.round;
  const round = seen.listed && !handled ? seen.round + 1 : seen.round;
  setSeen({ listed, round });
  return round;
}

export function ApprovalView({
  port,
  asker,
  preset,
  listed = true,
  handled = false,
  onTitle,
}: {
  port: ApprovalPort;
  asker?: RequestAsker;
  preset?: ApprovalPresetPort;
  listed?: boolean;
  handled?: boolean;
  onTitle?(title: string): void;
}) {
  const round = useRound(listed, handled);
  const titled = useMemo(
    () => (onTitle === undefined ? port : titledApprovalPort(port, onTitle)),
    [port, onTitle],
  );
  const scroll = useRef<ScrollViewInstance>(null);
  const offset = useRef(0);
  const reveal = useMemo<RevealTarget>(
    () => ({
      top: REVEAL_TOP,
      reveal: (delta) =>
        scroll.current?.scrollTo({ y: Math.max(0, offset.current + delta), animated: false }),
    }),
    [],
  );
  return (
    <RevealContext.Provider value={reveal}>
      <ScrollView
        ref={scroll}
        scrollEventThrottle={32}
        onScroll={({ nativeEvent }) => {
          offset.current = nativeEvent.contentOffset.y;
        }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingVertical: space.x4 }}
      >
        <ApprovalCard
          key={round}
          port={titled}
          {...(asker === undefined ? {} : { asker })}
          {...(preset === undefined ? {} : { preset })}
          decidedHere={handled}
          wide
        />
      </ScrollView>
    </RevealContext.Provider>
  );
}

export function QuestionView({
  port,
  botName,
  listed = true,
  handled = false,
}: {
  port: QuestionPort;
  botName: string;
  listed?: boolean;
  handled?: boolean;
}) {
  const round = useRound(listed, handled);
  return (
    <KeyboardFormScroll
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      contentContainerStyle={{ paddingVertical: space.x4 }}
    >
      <QuestionCard key={round} port={port} botName={botName} wide expandInput />
    </KeyboardFormScroll>
  );
}
