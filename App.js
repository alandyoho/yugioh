import React, { useEffect } from 'react';
import { Image, StatusBar } from 'react-native';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { NavigationContainer, DarkTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PortalHost } from './src/components/Portal';
import { UpdateBanner } from './src/utils/appUpdates';

import userReducer from './src/reducer';
import { HomePage } from './src';
import AuthLoadingScreen from './src/AuthLoadingPage';
import PlayerPage from './src/PlayerPage';
import DuelHistoryPage from './src/DuelHistoryPage';
import WelcomePage from './src/WelcomePage';
import TutorialPage from './src/TutorialPage';
import LessonPage from './src/LessonPage';
import TutorialDuelPage from './src/TutorialDuelPage';
import DraggableDuelingRoomPage from './src/DraggableDuelingRoomPage';
import MainDeckDeckConstructor from './src/MainDeckDeckConstructor';
import ExtraDeckDeckConstructor, { SideDeckDeckConstructor } from './src/ExtraDeckDeckConstructor';
import Welcome from './src/screens/Welcome';
import Login from './src/screens/Login';
import SignUp from './src/screens/SignUp';
import Forgot from './src/screens/Forgot';
import { colors } from './src/ui/theme';
import { withLegacyNavigation, navigationRef } from './src/navigation/legacyNavigation';
import { createDeckPager } from './src/navigation/DeckPager';
import DeckHeader from './src/components/DeckHeader';
import DeckConstructorTabBar from './src/navigation/DeckConstructorTabBar';

const store = createStore(userReducer);

// iOS takes every tap on the strip where the clock shows, so the menu button there only works while
// the status bar is hidden. The screens have to ask for that themselves: StatusBar.setHidden alone
// doesn't hide it over them.
const fullScreen = { statusBarHidden: true };

// Behind every screen, so none of them flashes white while it opens.
const navigationTheme = { ...DarkTheme, colors: { ...DarkTheme.colors, primary: colors.accent, background: colors.backdrop, card: colors.surface, text: colors.text, border: colors.border } };

const RootStack = createNativeStackNavigator();
const AppStack = createNativeStackNavigator();
const AuthStack = createNativeStackNavigator();
const DeckTabs = createDeckPager();

const screen = (Component) => withLegacyNavigation(Component);

const Screens = {
  AuthLoading: screen(AuthLoadingScreen),
  HomePage: screen(HomePage),
  PlayerPage: screen(PlayerPage),
  DuelHistoryPage: screen(DuelHistoryPage),
  WelcomePage: screen(WelcomePage),
  TutorialPage: screen(TutorialPage),
  LessonPage: screen(LessonPage),
  TutorialDuelPage: screen(TutorialDuelPage),
  MainDeckDeckConstructor: screen(MainDeckDeckConstructor),
  ExtraDeckDeckConstructor: screen(ExtraDeckDeckConstructor),
  SideDeckDeckConstructor: screen(SideDeckDeckConstructor),
  DraggableDuelingRoomPage: screen(DraggableDuelingRoomPage),
  Welcome: screen(Welcome),
  Login: screen(Login),
  SignUp: screen(SignUp),
  Forgot: screen(Forgot),
};

function DeckConstructorTabs() {
  return (
    <DeckTabs.Navigator
      initialRouteName="MainDeckDeckConstructor"
      header={() => <DeckHeader />}
      tabBar={(props) => <DeckConstructorTabBar {...props} />}
    >
      <DeckTabs.Screen name="MainDeckDeckConstructor" component={Screens.MainDeckDeckConstructor} />
      <DeckTabs.Screen name="TabsProfile" component={Screens.ExtraDeckDeckConstructor} />
      <DeckTabs.Screen name="SideDeckDeckConstructor" component={Screens.SideDeckDeckConstructor} />
    </DeckTabs.Navigator>
  );
}

const DeckConstructorPage = withLegacyNavigation(DeckConstructorTabs);

function AppFlow() {
  return (
    <AppStack.Navigator screenOptions={{ ...fullScreen, headerShown: false }}>
      <AppStack.Screen name="HomePage" component={Screens.HomePage} />
      <AppStack.Screen name="PlayerPage" component={Screens.PlayerPage} />
      <AppStack.Screen name="DuelHistoryPage" component={Screens.DuelHistoryPage} />
      {/* A new player's first screen. It has its own way out. */}
      <AppStack.Screen name="WelcomePage" component={Screens.WelcomePage} options={{ gestureEnabled: false, animation: 'fade' }} />
      <AppStack.Screen name="TutorialPage" component={Screens.TutorialPage} />
      {/* No swipe back: it would steal drags that start near the edge. */}
      <AppStack.Screen name="LessonPage" component={Screens.LessonPage} options={{ gestureEnabled: false }} />
      <AppStack.Screen name="TutorialDuelPage" component={Screens.TutorialDuelPage} options={{ gestureEnabled: false }} />
      <AppStack.Screen name="DeckConstructorPage" component={DeckConstructorPage} options={{ gestureEnabled: true }} />
      <AppStack.Screen name="DraggableDuelingRoomPage" component={Screens.DraggableDuelingRoomPage} options={{ gestureEnabled: false }} />
    </AppStack.Navigator>
  );
}

function AuthFlow() {
  return (
    <AuthStack.Navigator
      screenOptions={{
        ...fullScreen,
        headerTitle: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.backdrop },
        headerTintColor: colors.accent,
        contentStyle: { backgroundColor: colors.backdrop },
        headerBackButtonDisplayMode: 'minimal',
        headerBackImageSource: require('./assets/icons/back.png'),
      }}
    >
      <AuthStack.Screen name="Welcome" component={Screens.Welcome} options={{ headerShown: false }} />
      <AuthStack.Screen name="Login" component={Screens.Login} />
      <AuthStack.Screen name="SignUp" component={Screens.SignUp} />
      <AuthStack.Screen name="Forgot" component={Screens.Forgot} />
    </AuthStack.Navigator>
  );
}

export default function App() {
  useEffect(() => {
    StatusBar.setHidden(true);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Provider store={store}>
          {/* Popups (src/components/Dialog.js) render here, above the screens. */}
          <PortalHost>
          <NavigationContainer ref={navigationRef} theme={navigationTheme}>
            <RootStack.Navigator initialRouteName="AuthLoading" screenOptions={{ ...fullScreen, headerShown: false, animation: 'fade' }}>
              <RootStack.Screen name="AuthLoading" component={Screens.AuthLoading} />
              <RootStack.Screen name="App" component={AppFlow} />
              <RootStack.Screen name="Auth" component={AuthFlow} />
            </RootStack.Navigator>
          </NavigationContainer>
          {/* "A new version is ready": over-the-air updates (src/utils/appUpdates.js). */}
          <UpdateBanner />
          </PortalHost>
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
