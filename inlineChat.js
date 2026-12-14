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
  const card = { element, ref, embedded: { hostRef: ref }, engaged: false };
  publish([...cards, card]);
  return () => publish(cards.filter((item) => item.element !== element));
}

// Whether someone is using the chat in this card right now. Only then does
// T3 count the thread as visited (read).
export function engageChat(element, engaged) {
  const card = cards.find((item) => item.element === element);
  if (!card || card.engaged === engaged) return;
  publish(cards.map((item) => (item === card ? { ...item, engaged } : item)));
}

// One context for every chat card: true or false inside Fleet, undefined in
// T3's own views.
let Engaged = null;
export const engagedContext = (React) =>
  (Engaged ??= React.createContext(undefined));

// T3 marks a thread visited while its chat is on screen and the window has
// focus. In a Fleet card that would read every update the moment it lands,
// so the tracker only runs while the card is engaged. Elsewhere it is T3's.
export function visitTracker(React, Tracker) {
  const context = engagedContext(React);
  return function FleetVisitTracker(props) {
    const engaged = React.useContext(context);
    return engaged === false ? null : React.createElement(Tracker, props);
  };
}

export function withChats(React, createPortal, ChatView, Background, Panel, Route) {
  const h = React.createElement;
  const Engaged = engagedContext(React);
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
      ({ element, ref, embedded, engaged }) =>
        createPortal(
          h(ChatBoundary, null,
            h(Engaged.Provider, { value: engaged },
              h(Background, { value: true },
                h(Panel, { value: null },
                  h(ChatView, { ...ref, routeKind: "server", embedded }),
                ),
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
