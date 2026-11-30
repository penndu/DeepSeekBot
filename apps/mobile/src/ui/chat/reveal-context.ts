import { createContext } from 'react';

export interface RevealTarget {
  top: number;
  reveal(delta: number): void;
}

export const RevealContext = createContext<RevealTarget | undefined>(undefined);
