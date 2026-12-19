import {
  createContext,
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { Inspection } from "./useStory";

/** One selection per view. A room reading stays attached to its trigger. */
export type Popup =
  | (Inspection & { trigger: HTMLButtonElement })
  | "options"
  | "menu"
  | "settings"
  | "sources"
  | "comments"
  | "share"
  | "ad"
  | "algorithm"
  | "pause"
  | null;

export const PopupContext = createContext<
  [Popup, Dispatch<SetStateAction<Popup>>] | null
>(null);

export function usePopup() {
  const state = useContext(PopupContext);
  if (!state) throw new Error("Missing popup context");
  return state;
}

const controls = "button:enabled, input:enabled, a[href], [tabindex='0']";

type Surface = {
  /** Use a page name to refocus when a menu changes page. */
  active?: boolean | string;
  onDismiss: () => void;
  onEscape?: () => void;
  returnTo?: RefObject<HTMLElement | null>;
  focusPanel?: boolean;
  /** A nonmodal reading keeps focus on its room object. */
  anchor?: HTMLElement | null;
};

/**
 * Keep each surface in its own coordinate system, including the projected
 * phone. A native modal in the top layer would lose the phone's transform.
 */
export function usePopupSurface<T extends HTMLElement = HTMLDivElement>({
  active = true,
  onDismiss,
  onEscape = onDismiss,
  returnTo,
  focusPanel = false,
  anchor,
}: Surface) {
  const ref = useRef<T>(null);
  const dismiss = useEffectEvent(onDismiss);
  const escape = useEffectEvent(onEscape);

  useLayoutEffect(() => {
    const panel = ref.current;
    if (!active || !panel) return;
    const previous = document.activeElement;
    const trigger = returnTo;
    const buttons = () =>
      Array.from(panel.querySelectorAll<HTMLElement>(controls)).filter(
        (el) => el.getClientRects().length && !el.closest("[inert]"),
      );
    if (!anchor) {
      const first = focusPanel ? panel : (buttons()[0] ?? panel);
      first.focus({ preventScroll: true });
    }

    function key(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) escape();
      } else if (event.key === "Tab" && !anchor) {
        const items = buttons();
        const first = items[0] ?? panel;
        const last = items.at(-1) ?? panel;
        const at = document.activeElement;
        if (
          at === panel ||
          at === (event.shiftKey ? first : last) ||
          !panel?.contains(at)
        ) {
          event.preventDefault();
          (event.shiftKey ? last : first)?.focus();
        }
      }
    }

    function outside(event: Event) {
      if (
        import.meta.env.DEV &&
        event.target instanceof Element &&
        event.target.closest(".shot-menu")
      )
        return;
      const path = event.composedPath();
      if (!panel || path.includes(panel) || (anchor && path.includes(anchor)))
        return;
      if (anchor) {
        if (event.type === "pointerdown" || event.type === "focusin") dismiss();
        return;
      }
      // A click that dismisses a sheet must not also like a video or move
      // the camera. Wait for the click so the release still hits the cover.
      event.preventDefault();
      event.stopPropagation();
      if (event.type === "click") dismiss();
      if (event.type === "focusin") panel.focus({ preventScroll: true });
    }

    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("click", outside, true);
    document.addEventListener("focusin", outside, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("click", outside, true);
      document.removeEventListener("focusin", outside, true);
      // The trigger may be inert or temporarily absent until React commits.
      if (!anchor)
        queueMicrotask(() => {
          if (document.activeElement !== document.body) return;
          const target = trigger?.current ?? previous;
          if (target instanceof HTMLElement)
            target.focus({ preventScroll: true });
        });
    };
  }, [active, anchor, focusPanel, returnTo]);

  return {
    ref,
    role: active && !anchor ? "dialog" : undefined,
    "aria-modal": active && !anchor ? true : undefined,
    tabIndex: active && !anchor ? -1 : undefined,
  };
}
