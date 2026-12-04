import {
  createContext,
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

function LayerFrame({
  layer,
  onReady,
}: {
  layer: SessionLayer;
  onReady?: (layer: SessionLayer) => void;
}) {
  const shown = onReady === undefined;
  const state = useMemo(() => ({ shown, ready: () => onReady?.(layer) }), [shown, onReady, layer]);
  return (
    <View
      testID={shown ? 'session-layer-shown' : 'session-layer-incoming'}
      style={[fill, { opacity: shown ? 1 : 0 }]}
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
    >
      <LayerContext.Provider value={state}>{layer.node}</LayerContext.Provider>
    </View>
  );
}

export function SessionSwap({ layer }: { layer: SessionLayer }) {
  const [shown, setShown] = useState(layer);
  const incoming = layer.key === shown.key ? undefined : layer;
  const incomingKey = incoming?.key;
  const latest = useRef(layer);
  latest.current = layer;
  useLayoutEffect(() => {
    if (incomingKey === undefined) return;
    const timer = setTimeout(() => setShown(latest.current), SESSION_SWAP_CAP_MS);
    return () => clearTimeout(timer);
  }, [incomingKey]);
  return (
    <View style={{ flex: 1 }}>
      {incoming === undefined ? null : (
        <LayerFrame key={incoming.key} layer={incoming} onReady={setShown} />
      )}
      <LayerFrame key={shown.key} layer={incoming === undefined ? layer : shown} />
    </View>
  );
}
