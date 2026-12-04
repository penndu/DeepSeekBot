import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { View } from 'react-native';

export const SESSION_SWAP_CAP_MS = 1500;

export type SessionLayer = { key: string; node: ReactNode };

type LayerState = { shown: boolean; ready(): void };

const LayerContext = createContext<LayerState>({ shown: true, ready: () => {} });

export function useSessionLayerShown(): boolean {
  return useContext(LayerContext).shown;
}

export function useReportSessionReady(ready: boolean): void {
  const layer = useContext(LayerContext);
  useLayoutEffect(() => {
    if (ready) layer.ready();
  }, [ready, layer]);
}

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

const idle = () => {};

function LayerFrame({
  layer,
  shown,
  onReady,
}: {
  layer: SessionLayer;
  shown: boolean;
  onReady?: (layer: SessionLayer) => void;
}) {
  const state = useMemo(
    () => ({ shown, ready: onReady === undefined ? idle : () => onReady(layer) }),
    [shown, onReady, layer],
  );
  return (
    <View
      testID={shown ? 'session-layer-shown' : 'session-layer-hidden'}
      style={[fill, { opacity: shown ? 1 : 0 }]}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    >
      <LayerContext.Provider value={state}>{layer.node}</LayerContext.Provider>
    </View>
  );
}

type Swap = { shown: SessionLayer; leaving?: SessionLayer | undefined };

export function SessionSwap({ layer }: { layer: SessionLayer }) {
  const [swap, setSwap] = useState<Swap>({ shown: layer });
  const { shown } = swap;
  const incoming = layer.key === shown.key ? undefined : layer;
  const leaving = swap.leaving?.key === layer.key ? undefined : swap.leaving;
  const incomingKey = incoming?.key;
  const leavingKey = leaving?.key;
  const latest = useRef(layer);
  latest.current = layer;
  const promote = useCallback((next: SessionLayer) => {
    setSwap((now) => (now.shown.key === next.key ? now : { shown: next, leaving: now.shown }));
  }, []);
  useLayoutEffect(() => {
    if (incomingKey === undefined) return;
    const timer = setTimeout(() => promote(latest.current), SESSION_SWAP_CAP_MS);
    return () => clearTimeout(timer);
  }, [incomingKey, promote]);
  useLayoutEffect(() => {
    if (leavingKey === undefined) return;
    const frame = requestAnimationFrame(() =>
      setSwap((now) => (now.leaving === undefined ? now : { shown: now.shown })),
    );
    return () => cancelAnimationFrame(frame);
  }, [leavingKey]);
  return (
    <View style={{ flex: 1 }}>
      {leaving === undefined ? null : (
        <LayerFrame key={leaving.key} layer={leaving} shown={false} />
      )}
      {incoming === undefined ? null : (
        <LayerFrame key={incoming.key} layer={incoming} shown={false} onReady={promote} />
      )}
      <LayerFrame key={shown.key} layer={incoming === undefined ? layer : shown} shown />
    </View>
  );
}
