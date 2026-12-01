import { useLocalSearchParams } from 'expo-router';

import { ConversationPages } from '../../../../src/ui/chat/conversation-pages';
import { ChatIslandScreen } from '../../../../src/ui/shell/tab-island-screen';

export default function ChannelScreen() {
  const { id, focus, focusRequest, focusWindow, hostId, person } = useLocalSearchParams<{
    id: string;
    hostId?: string;
    person?: string;
    focus?: string;
    focusRequest?: string;
    focusWindow?: string;
  }>();
  return (
    <ChatIslandScreen>
      <ConversationPages
        expectedHostId={hostId}
        place={{
          kind: 'channel',
          channelId: id,
          ...(person ? { personName: person } : {}),
        }}
        focus={focus}
        focusRequest={focusRequest}
        latestWindowOnly={focusWindow === 'latest'}
      />
    </ChatIslandScreen>
  );
}
