// Portals keep the router and T3 providers from the chat route. Only the
// destination changes. A stable snapshot keeps live updates out of React.
let cards = [];
const listeners = new Set();
const snapshot = () => cards;
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function publish(next) {
  cards = next;
  for (const listener of listeners) listener();
}

export function mountChat(element, ref) {
  const card = { element, ref, embedded: { hostRef: ref } };
  publish([...cards, card]);
  return () => publish(cards.filter((item) => item !== card));
}

export function withChats(React, createPortal, ChatView, Background, Panel, Route) {
  const h = React.createElement;
  class ChatBoundary extends React.Component {
    state = { failed: false };
    static getDerivedStateFromError() {
      return { failed: true };
    }
    render() {
      return this.state.failed
        ? h("p", null, "Chat unavailable. Click the card title for quick view.")
        : this.props.children;
    }
  }
  function Chats() {
    return React.useSyncExternalStore(subscribe, snapshot).map(
      ({ element, ref, embedded }) =>
        createPortal(
          h(ChatBoundary, null,
            h(Background, { value: true },
              h(Panel, { value: null },
                h(ChatView, { ...ref, routeKind: "server", embedded }),
              ),
            ),
          ),
          element,
          JSON.stringify([ref.environmentId, ref.threadId]),
        ),
    );
  }
  return function FleetChatRoute(props) {
    return h(React.Fragment, null, h(Route, props), h(Chats));
  };
}
