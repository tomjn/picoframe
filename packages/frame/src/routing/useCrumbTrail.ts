import { useCallback, useRef, useSyncExternalStore } from "react";
import { useOptionalPersistentStore } from "../settings/SettingsStoreProvider";
import { type Crumb, type CrumbResolvers, buildCrumbTrail } from "./crumbs";

/** No store, or nothing on this path that could change. Subscribe to nothing. */
const noopSubscribe = () => () => {};

/**
 * The breadcrumb trail for a path, kept current as persisted values change.
 *
 * A `crumb` function usually turns an opaque id in the URL into a name it reads from
 * the store, and the name can change while you sit on the page. The top bar owns no
 * setting of its own, so nothing re-rendered it and the trail kept the name the page
 * had when you arrived. This subscribes on the crumb's behalf: while the current path
 * resolves through a function, any write to the store re-resolves the trail.
 *
 * A crumb function is called during this render, so it must stay a plain function. It
 * may read the store synchronously, and it must not call hooks: the number of crumbs
 * follows the path, so hooks inside one would change order on every navigation. That
 * is why the frame subscribes to every key rather than the ones a crumb read. It
 * cannot see them.
 *
 * A crumb that reads something else, such as a document the app loads itself, names
 * that source with its route's `crumbSubscribe`, and the trail re-resolves when it
 * fires too.
 *
 * A path made only of string and array crumbs subscribes to nothing, so a bar over
 * static routes costs what it always did.
 */
export function useCrumbTrail(resolvers: CrumbResolvers, pathname: string): Crumb[] {
  const store = useOptionalPersistentStore();
  const { crumbs, dynamic, subscribers } = buildCrumbTrail(resolvers, pathname);

  // The routes' own sources, kept as the same array while the same routes are on the
  // path, so a re-render does not drop and remake every subscription.
  const watched = useRef(subscribers);
  if (
    watched.current.length !== subscribers.length ||
    watched.current.some((s, i) => s !== subscribers[i])
  ) {
    watched.current = subscribers;
  }
  const routeSources = watched.current;
  // Counts changes from the routes' own sources, which have no revision of their own.
  const routeChanges = useRef(0);

  const live = store !== null && dynamic;
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!live && routeSources.length === 0) return noopSubscribe();
      const stops = routeSources.map((source) =>
        source(() => {
          routeChanges.current++;
          onChange();
        }),
      );
      if (live && store) stops.push(store.subscribeAny(onChange));
      return () => {
        for (const stop of stops) stop();
      };
    },
    [store, live, routeSources],
  );
  const revision = useCallback(
    () => `${live && store ? store.revision() : 0}:${routeChanges.current}`,
    [store, live],
  );
  // The value is the render itself: a bumped revision re-runs this hook, which resolves
  // the crumbs again against what the store, or a route's own source, now holds.
  useSyncExternalStore(subscribe, revision, revision);

  return crumbs;
}
