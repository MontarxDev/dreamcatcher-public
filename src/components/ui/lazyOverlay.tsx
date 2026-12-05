import {
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type LazyExoticComponent,
} from "react";

/**
 * Code-split a dialog that is mounted app-wide but only visible on demand.
 *
 * The overlay's code is not downloaded/parsed until `useWanted()` is true for the
 * first time; after that it stays mounted (so its own close/reset effects behave
 * exactly as before). The big dialogs (Story Bible, Settings, Canvas, World Map,
 * Draft...) were all in the 1.98 MB entry chunk.
 */
export function lazyOverlay(
  load: () => Promise<{ default: ComponentType }>,
  useWanted: () => boolean,
): ComponentType {
  let Lazy: LazyExoticComponent<ComponentType> | null = null;
  return function LazyOverlay() {
    const wanted = useWanted();
    const [seen, setSeen] = useState(wanted);
    if (wanted && !seen) setSeen(true);
    if (!seen) return null;
    Lazy ??= lazy(load);
    return (
      <Suspense fallback={null}>
        <Lazy />
      </Suspense>
    );
  };
}
