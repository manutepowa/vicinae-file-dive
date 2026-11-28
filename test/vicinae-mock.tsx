/**
 * Minimal stand-in for `@vicinae/api` used by UI tests. It mirrors the runtime behaviour relevant
 * to navigation (verified in Vicinae v0.30.1 `extension-manager/src/navigation-provider.tsx`):
 * pushed views are appended to a stack, every entry stays mounted, and pop removes only the top.
 * Components render to plain host nodes so tests can inspect items and trigger actions.
 */
import React, { createContext, useContext, useState, type ReactNode } from "react";

type Nav = { push: (node: ReactNode) => void; pop: () => void };
const NavContext = createContext<Nav | null>(null);

export const useNavigation = (): Nav => {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("useNavigation outside of NavigationProvider");
  return nav;
};

export let navigation: Nav & { depth: () => number } = null as never;

export function NavigationProvider({ root }: { root: ReactNode }) {
  const [stack, setStack] = useState<ReactNode[]>([root]);
  const nav: Nav = {
    push: (node) => setStack((s) => [...s, node]),
    pop: () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)),
  };
  navigation = { ...nav, depth: () => stack.length };
  return (
    <NavContext.Provider value={nav}>
      {stack.map((node, i) => React.createElement("view", { key: i, index: i }, node))}
    </NavContext.Provider>
  );
}

const host =
  (type: string) =>
  ({ children, ...props }: { children?: ReactNode; [k: string]: unknown }) =>
    React.createElement(type, props, children as ReactNode);

const ListBase = host("list") as any;
ListBase.Item = ({ actions, ...props }: { actions?: ReactNode; [k: string]: unknown }) =>
  React.createElement("item", props, actions);
ListBase.Section = host("section");
ListBase.EmptyView = ({ actions, ...props }: { actions?: ReactNode; [k: string]: unknown }) =>
  React.createElement("empty", props, actions);
export const List = ListBase;

const PanelBase = host("panel") as any;
PanelBase.Section = host("panel-section");
export const ActionPanel = PanelBase;

const ActionBase = (props: { title: string; onAction: () => void }) =>
  React.createElement("action", { title: props.title, onAction: props.onAction });
(ActionBase as any).CopyToClipboard = (props: { title?: string; content: string }) =>
  React.createElement("action", { title: props.title ?? "Copy", onAction: () => {} });
(ActionBase as any).Push = function Push(props: { title: string; target: ReactNode }) {
  const { push } = useNavigation();
  return React.createElement("action", { title: props.title, onAction: () => push(props.target) });
};
export const Action = ActionBase as any;

export const Icon = new Proxy({}, { get: (_t, name) => String(name) }) as Record<string, string>;

export const FileSearch = {
  search: async () => {
    throw new Error("FileSearch must be injected through services in tests");
  },
};
export const open = async () => {
  throw new Error("open() must not be called directly in tests");
};
export const closeMainWindow = async () => {};
export const showToast = async () => ({});
export const Toast = { Style: { Failure: "failure", Success: "success" } };
