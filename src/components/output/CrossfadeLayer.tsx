import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

interface LayerEntry {
  id: number;
  key: string;
  node: ReactNode;
}

interface CrossfadeState {
  seq: number;
  current: LayerEntry;
  previous: LayerEntry | null;
  animDurationMs: number;
}

/**
 * Flicker-free GPU-composited opacity crossfade layer.
 * Transitions state synchronously during render before DOM commit and drives opacity
 * atomically via CSS @keyframes so the incoming slide never flashes at opacity 1 before fading in
 * and the outgoing slide stays mounted without remounting until the fade finishes.
 */
export function CrossfadeLayer({
  transitionKey,
  enabled,
  durationMs,
  style,
  children,
}: {
  transitionKey: string;
  enabled: boolean;
  durationMs: number;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const committedNodeRef = useRef<ReactNode>(children);
  const [state, setState] = useState<CrossfadeState>(() => ({
    seq: 0,
    current: { id: 0, key: transitionKey, node: children },
    previous: null,
    animDurationMs: 0,
  }));

  // Derive the new crossfade pair synchronously during render so the browser NEVER paints
  // the new slide at full opacity before starting the 0 -> 1 animation.
  if (transitionKey !== state.current.key) {
    const prevSnapshot: LayerEntry = {
      id: state.current.id,
      key: state.current.key,
      node: committedNodeRef.current,
    };
    if (enabled && durationMs > 0) {
      const nextSeq = state.seq + 1;
      setState({
        seq: nextSeq,
        current: { id: nextSeq, key: transitionKey, node: children },
        previous: prevSnapshot,
        animDurationMs: durationMs,
      });
    } else {
      setState({
        seq: state.seq,
        current: { id: state.current.id, key: transitionKey, node: children },
        previous: null,
        animDurationMs: 0,
      });
    }
  }

  useLayoutEffect(() => {
    committedNodeRef.current = children;
  }, [children]);

  const prevId = state.previous?.id ?? null;
  const animMs = state.animDurationMs;

  useEffect(() => {
    if (prevId === null || animMs <= 0) return;
    const timer = setTimeout(() => {
      setState((s) => (s.previous?.id === prevId ? { ...s, previous: null } : s));
    }, animMs + 40);
    return () => clearTimeout(timer);
  }, [prevId, animMs]);

  const currentNode = state.current.key === transitionKey ? children : state.current.node;
  const fading = Boolean(enabled && state.previous && state.animDurationMs > 0);

  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 1 }}>
      {fading && state.previous && (
        <div
          key={state.previous.id}
          aria-hidden="true"
          data-testid="crossfade-outgoing"
          style={{
            position: "absolute",
            inset: 0,
            ...style,
            animation: `ll-fade-out ${state.animDurationMs}ms ease-in-out both`,
            pointerEvents: "none",
            willChange: "opacity",
          }}
        >
          {state.previous.node}
        </div>
      )}
      <div
        key={state.current.id}
        data-testid="crossfade-current"
        style={{
          position: "absolute",
          inset: 0,
          ...style,
          ...(fading
            ? {
                animation: `ll-fade-in ${state.animDurationMs}ms ease-in-out both`,
                willChange: "opacity",
              }
            : {}),
        }}
      >
        {currentNode}
      </div>
    </div>
  );
}
