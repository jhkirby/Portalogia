// Project: Portalogia
// Owner: Joshua H. Kirby
// Copyright (c) 2026 Joshua H. Kirby. All rights reserved.
// Last Modified: 2026-12-18

/**
 * Keeps what is typed into the app's private editors (a comment, a text box) away from the page they sit on
 * (SEC-011). The editors live in a closed shadow root in the page, but a key event starts its journey at `window`, so
 * a site's own listener there would hear every key before the editor did.
 *
 * This preload runs before any of the page's scripts, so the listeners added here, on `window` in the capture phase,
 * are the first to hear each event. When an event is for one of the guarded editors, it is stopped there
 * (`stopImmediatePropagation`), so no listener the page adds, anywhere, hears it. The editor's own handlers are then
 * called here instead, in the order the event would have reached them. Typing itself is the browser's default action,
 * which stopping the event doesn't cancel, so text, the caret, IME, undo and paste all work as before.
 *
 * Shared by the tab preload's modules, which are one bundle (`tabZoom.ts`).
 */

/** The events that carry what is typed: keys, text going in, IME composition, and pasted text. */
const TYPING_EVENTS = [
  'keydown',
  'keyup',
  'keypress',
  'beforeinput',
  'input',
  'textInput',
  'compositionstart',
  'compositionupdate',
  'compositionend',
  'paste',
] as const;

/** One of `TYPING_EVENTS`. */
export type TypingEventType = (typeof TYPING_EVENTS)[number];

type Handler = (event: Event) => void;

/** Each guarded editor's shadow root, by its host (what the page sees as the event's target). */
const guardedRoots = new Map<Element, ShadowRoot>();

/**
 * Keys pressed in a guarded editor and not yet let go (by `code`). A key that ends the editing (Enter saving a comment)
 * moves focus out before it is released, and its release would otherwise reach the page.
 */
const heldKeys = new Set<string>();

/** The editors' own handlers, by the element they belong to and the event's type. */
const handlers = new WeakMap<EventTarget, Map<string, Handler[]>>();

/**
 * Guards an editor's shadow root: from now on, typing events inside it reach only the handlers given to `onPrivate`.
 * @param host The element the shadow root is attached to.
 * @param root The shadow root.
 */
export function guardTyping(host: Element, root: ShadowRoot): void {
  guardedRoots.set(host, root);
}

/**
 * Listens for a typing event on an element of a guarded editor (or on its host), in place of `addEventListener`,
 * which never fires for these events there any more.
 * @param target The element.
 * @param type The event.
 * @param handler Called with the event, in bubbling order: the focused element first, then its ancestors, the host
 *   last.
 */
export function onPrivate<K extends TypingEventType>(
  target: Element,
  type: K,
  handler: (event: K extends `key${string}` ? KeyboardEvent : Event) => void,
): void {
  let byType = handlers.get(target);
  if (!byType) {
    byType = new Map();
    handlers.set(target, byType);
  }
  const list = byType.get(type) ?? [];
  list.push(handler as Handler);
  byType.set(type, list);
}

/**
 * Stops a typing event meant for a guarded editor before anything of the page's hears it, then calls the editor's
 * own handlers.
 * @param event The event, as `window` sees it: its target is the editor's host, the shadow root being closed.
 */
function guard(event: Event): void {
  const host = event.target instanceof Element ? event.target : null;
  const root = host ? guardedRoots.get(host) : undefined;
  const code = event instanceof KeyboardEvent ? event.code : '';
  if (!host || !root) {
    // The release of a key pressed in an editor, after focus left it: the page doesn't hear that either.
    if (event.type === 'keyup' && heldKeys.delete(code)) {
      event.stopImmediatePropagation();
    }
    return;
  }
  event.stopImmediatePropagation();
  if (event.type === 'keydown') {
    heldKeys.add(code);
  } else if (event.type === 'keyup') {
    heldKeys.delete(code);
  }
  // Typing goes to the focused element; inside a closed root only the root itself knows which one that is.
  const path: Element[] = [];
  for (let node: Node | null = root.activeElement; node && node !== root; node = node.parentNode) {
    if (node instanceof Element) {
      path.push(node);
    }
  }
  path.push(host);
  for (const element of path) {
    for (const handler of handlers.get(element)?.get(event.type) ?? []) {
      handler(event);
    }
  }
}

for (const type of TYPING_EVENTS) {
  window.addEventListener(type, guard, true);
}
