/*
 * A tiny stand-in for React's hooks, so the app's own hooks (useFeed,
 * useStory) run in Node without a browser. `mount` renders a function that
 * calls hooks; state changes mark it dirty and `flush` renders it again
 * until it settles, the way React would.
 */

// Vite loads its own copy of this file for the app's `import "react"`, so
// the render in progress is kept where both copies can see it.
const shared = (globalThis.__simReact ??= { current: null });

function sameDeps(a, b) {
  if (a === undefined || b === undefined) return false;
  if (a.length !== b.length) return false;
  return a.every((value, i) => Object.is(value, b[i]));
}

function slot(make) {
  const inst = shared.current;
  if (inst === null) throw new Error("hook called outside a render");
  const index = inst.cursor++;
  if (index >= inst.hooks.length) inst.hooks.push(make());
  return inst.hooks[index];
}

export function useState(initial) {
  const inst = shared.current;
  const hook = slot(() => {
    const h = { value: typeof initial === "function" ? initial() : initial };
    h.set = (next) => {
      const value = typeof next === "function" ? next(h.value) : next;
      if (!Object.is(value, h.value)) {
        h.value = value;
        inst.dirty = true;
      }
    };
    return h;
  });
  return [hook.value, hook.set];
}

export function useReducer(reducer, initialArg, init) {
  const inst = shared.current;
  const hook = slot(() => {
    const h = {
      value: init === undefined ? initialArg : init(initialArg),
      reducer,
    };
    h.dispatch = (action) => {
      const value = h.reducer(h.value, action);
      if (!Object.is(value, h.value)) {
        h.value = value;
        inst.dirty = true;
      }
    };
    return h;
  });
  hook.reducer = reducer;
  return [hook.value, hook.dispatch];
}

export function useRef(initial) {
  return slot(() => ({ current: initial }));
}

export function useMemo(make, deps) {
  const hook = slot(() => ({ deps: undefined, value: undefined }));
  if (!sameDeps(hook.deps, deps)) {
    hook.value = make();
    hook.deps = deps;
  }
  return hook.value;
}

export function useCallback(fn, deps) {
  return useMemo(() => fn, deps);
}

export function useEffect(effect, deps) {
  const inst = shared.current;
  const hook = slot(() => ({ deps: undefined, cleanup: undefined }));
  if (!sameDeps(hook.deps, deps)) {
    hook.deps = deps;
    inst.effects.push(() => {
      if (typeof hook.cleanup === "function") hook.cleanup();
      hook.cleanup = effect();
    });
  }
}

export const useLayoutEffect = useEffect;

/** Renders `component` and keeps its hooks; `flush()` re-renders while dirty. */
export function mount(component) {
  const inst = { hooks: [], cursor: 0, dirty: true, effects: [], output: null };
  function renderOnce() {
    inst.dirty = false;
    inst.cursor = 0;
    inst.effects = [];
    shared.current = inst;
    try {
      inst.output = component();
    } finally {
      shared.current = null;
    }
    const effects = inst.effects;
    inst.effects = [];
    for (const run of effects) run();
  }
  return {
    /** Renders until nothing changes any more. Returns what it rendered. */
    flush() {
      let guard = 0;
      while (inst.dirty) {
        if (++guard > 200) throw new Error("render did not settle");
        renderOnce();
      }
      return inst.output;
    },
    /** Forces one more render (e.g. after the clock moved). */
    touch() {
      inst.dirty = true;
    },
    get output() {
      return inst.output;
    },
    unmount() {
      for (const hook of inst.hooks) {
        if (hook && typeof hook.cleanup === "function") hook.cleanup();
      }
    },
  };
}

export default {
  useState,
  useReducer,
  useRef,
  useMemo,
  useCallback,
  useEffect,
  useLayoutEffect,
};
