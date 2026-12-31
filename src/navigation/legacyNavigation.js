// Adapter that lets the screens written for react-navigation 3 run on React Navigation 7.
// It gives each screen a `navigation` prop with the v3 surface the code uses:
// navigation.state.params, navigation.getParam(), and navigate() that goes back to a
// screen already in the stack (v7's navigate pushes instead) or switches between the
// root "AuthLoading" / "App" / "Auth" flows the way createSwitchNavigator did.
import React, { createContext, useContext } from 'react';
import { createNavigationContainerRef } from '@react-navigation/native';

// Root navigator handle. The auth listener started on the loading screen keeps running for the
// life of the app (log in, sign up and log out all rely on it), so it must be able to switch
// flows after that screen has unmounted.
export const navigationRef = createNavigationContainerRef();

const ParentParamsContext = createContext({});
export const SWITCH_ROUTES = ['AuthLoading', 'App', 'Auth'];

function findStackContaining(navigation, name) {
  let nav = navigation;
  while (nav) {
    const state = nav.getState();
    if (state && state.type === 'stack' && state.routes.some(r => r.name === name)) return nav;
    nav = nav.getParent();
  }
  return null;
}

function rootOf(navigation) {
  let nav = navigation;
  while (nav.getParent()) nav = nav.getParent();
  return nav;
}

export function createLegacyNavigation(navigation, route, parentParams) {
  const params = { ...parentParams, ...(route.params || {}) };
  const navigate = (name, navParams) => {
    if (SWITCH_ROUTES.includes(name)) {
      // createSwitchNavigator semantics: replace everything, no going back,
      // and do nothing if that flow is already showing (e.g. "Auth" while signing up).
      const root = navigationRef.isReady() ? navigationRef : rootOf(navigation);
      const rootState = root.getRootState ? root.getRootState() : root.getState();
      if (rootState && rootState.routes[rootState.index].name === name) return;
      root.reset({ index: 0, routes: [{ name, params: navParams }] });
      return;
    }
    const stack = findStackContaining(navigation, name);
    if (stack) {
      stack.popTo(name, navParams);
    } else {
      navigation.navigate(name, navParams);
    }
  };
  return new Proxy(navigation, {
    get(target, key) {
      switch (key) {
        case 'state':
          return { params, routeName: route.name, key: route.key };
        case 'getParam':
          return (name, fallback) => (params[name] !== undefined ? params[name] : fallback);
        case 'navigate':
          return navigate;
        default: {
          const value = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        }
      }
    },
  });
}

export function withLegacyNavigation(Screen) {
  function LegacyScreen({ navigation, route }) {
    const parentParams = useContext(ParentParamsContext);
    const legacyNavigation = createLegacyNavigation(navigation, route, parentParams);
    return (
      <ParentParamsContext.Provider value={legacyNavigation.state.params}>
        <Screen navigation={legacyNavigation} />
      </ParentParamsContext.Provider>
    );
  }
  LegacyScreen.displayName = `Legacy(${Screen.displayName || Screen.name || 'Screen'})`;
  return LegacyScreen;
}
