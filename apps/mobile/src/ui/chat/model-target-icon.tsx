import type { ModelBrand } from '@botharness/host-client/shared/model-brand';
import type { ColorValue } from 'react-native';

import { EngineBrandIcon } from './engine-brand-icon';
import { ModelBrandIcon } from './model-brand-icon';

interface TargetIcon {
  brand?: ModelBrand | undefined;
  external?: boolean | undefined;
}

export function ModelTargetIcon({
  target,
  color,
  size,
}: {
  target: TargetIcon;
  color: ColorValue;
  size: number;
}) {
  return target.external ? (
    <EngineBrandIcon brand={target.brand} size={size} color={color} />
  ) : (
    <ModelBrandIcon brand={target.brand} size={size} color={color} />
  );
}
