// Lets a component draw something (a popup) at the top of the app, above every screen,
// menu and tab bar. Put <PortalHost> once around the app; then portal.add(element) returns a
// key to pass to portal.update(key, element) and portal.remove(key).
// Stands in for react-native-root-siblings.
import React, { Component } from 'react';
import AlertLayer from './AlertLayer';

let host = null;
let nextKey = 1;
const items = new Map(); // kept here too, so anything added before the host mounts still shows

export const portal = {
  add(element) {
    const key = nextKey++;
    items.set(key, element);
    if (host) host.refresh();
    return key;
  },
  update(key, element) {
    if (!items.has(key)) return;
    items.set(key, element);
    if (host) host.refresh();
  },
  remove(key) {
    if (!items.delete(key)) return;
    if (host) host.refresh();
  },
};

export class PortalHost extends Component {
  state = { version: 0 };

  componentDidMount() {
    host = this;
    if (items.size) this.refresh();
  }

  componentWillUnmount() {
    if (host === this) host = null;
  }

  refresh() {
    this.setState((s) => ({ version: s.version + 1 }));
  }

  render() {
    return (
      <>
        {this.props.children}
        {Array.from(items, ([key, element]) => <React.Fragment key={key}>{element}</React.Fragment>)}
        <AlertLayer />
      </>
    );
  }
}
