export interface PrivateAccessNoticeDetails {
  viewerName: string;
  objectKind: 'bot' | 'channel' | 'dm' | 'bot-dm';
  objectName: string;
}

export function readPrivateAccessNoticeDetails(
  value: unknown,
): PrivateAccessNoticeDetails | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  if (!('viewerName' in value) || typeof value.viewerName !== 'string') return undefined;
  if (!('objectName' in value) || typeof value.objectName !== 'string') return undefined;
  if (!('objectKind' in value)) return undefined;
  const { viewerName, objectName, objectKind } = value;
  if (
    objectKind !== 'bot' &&
    objectKind !== 'channel' &&
    objectKind !== 'dm' &&
    objectKind !== 'bot-dm'
  )
    return undefined;
  return { viewerName, objectName, objectKind };
}
