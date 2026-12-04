import { Sheet } from '../chat/sheet';
import { useStrings } from '../strings';
import { FilterOptionsContent, type FilterSection } from './filter-options';

type Choice = { id: string; label: string; select(): void };
export type SessionOptionGroup = {
  id: string;
  label: string;
  selected: string;
  choices: Choice[];
};

type HostSessionOptionsSheetProps = {
  open: boolean;
  groups: readonly SessionOptionGroup[];
  onReset(): void;
  onClose(): void;
};

export function sessionFilterSections(groups: readonly SessionOptionGroup[]): FilterSection[] {
  return groups.map((group) => ({
    kind: 'choices',
    key: group.id,
    label: group.label,
    choices: group.choices.map((choice) => ({
      key: `${group.id}:${choice.id}`,
      label: choice.label,
      selected: group.selected === choice.id,
      testID: `host-sessions-${group.id}-${choice.id}`,
      choose: choice.select,
    })),
  }));
}

export function HostSessionOptionsSheet({
  open,
  groups,
  onReset,
  onClose,
}: HostSessionOptionsSheetProps) {
  const t = useStrings();
  return (
    <Sheet visible={open} label={t.hostSessions.options} onClose={onClose}>
      <FilterOptionsContent
        title={t.hostSessions.options}
        sections={sessionFilterSections(groups)}
        reset={{ label: t.activityReset, testID: 'host-sessions-reset', onPress: onReset }}
        onClose={onClose}
      />
    </Sheet>
  );
}
