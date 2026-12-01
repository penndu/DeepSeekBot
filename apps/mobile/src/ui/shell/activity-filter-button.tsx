import { useStrings } from '../strings';
import type { ActivityHeaderActionsProps } from './activity-header-actions';
import { HeaderAction } from './header-action';

export type ActivityFilterButtonProps = Pick<
  ActivityHeaderActionsProps,
  'filtered' | 'options' | 'onFilter'
>;

export function ActivityFilterButton({ filtered, onFilter }: ActivityFilterButtonProps) {
  const t = useStrings();
  return (
    <HeaderAction
      icon="filter"
      label={t.activityOptions}
      testID="activity-filter-button"
      active={filtered}
      onPress={onFilter}
    />
  );
}
