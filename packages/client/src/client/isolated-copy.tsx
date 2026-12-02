import { Fragment, type ReactElement } from 'react';

const SLOTS = ['\ue000', '\ue001'] as const;

export function IsolatedCopy({
  copy,
  values,
}: {
  copy(first: string, second: string): string;
  values: readonly string[];
}): ReactElement {
  return (
    <>
      {copy(SLOTS[0], SLOTS[1])
        .split(/([\ue000\ue001])/u)
        .map((part, index) => {
          const value = values[SLOTS.indexOf(part as (typeof SLOTS)[number])];
          return <Fragment key={index}>{value === undefined ? part : <bdi>{value}</bdi>}</Fragment>;
        })}
    </>
  );
}
