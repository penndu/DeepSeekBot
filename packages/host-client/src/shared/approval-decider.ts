export function approvalDeciderShown({
  teamMode,
  deciderId,
  humanMembers,
}: {
  teamMode: boolean;
  deciderId: string;
  humanMembers: readonly { humanId: string }[];
}): boolean {
  if (!teamMode) return false;
  if (humanMembers.length > 1) return true;
  return humanMembers.length === 1 && humanMembers[0]!.humanId !== deciderId;
}
