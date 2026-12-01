import { SessionDetailScreen } from '../../../../src/ui/chat/session-detail-screen';
import { ChatIslandScreen } from '../../../../src/ui/shell/tab-island-screen';

export default function SessionScreen() {
  return (
    <ChatIslandScreen>
      <SessionDetailScreen />
    </ChatIslandScreen>
  );
}
