import React, { useEffect } from 'react';
import { Image, StatusBar } from 'react-native';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { RootSiblingParent } from 'react-native-root-siblings';

import userReducer from './src/reducer';
import { HomePage, DuelingRoomPage } from './src';
import AuthLoadingScreen from './src/AuthLoadingPage';
import DraggableDuelingRoomPage from './src/DraggableDuelingRoomPage';
import MainDeckDeckConstructor from './src/MainDeckDeckConstructor';
import ExtraDeckDeckConstructor from './src/ExtraDeckDeckConstructor';
import Welcome from './src/screens/Welcome';
import Login from './src/screens/Login';
import SignUp from './src/screens/SignUp';
import Forgot from './src/screens/Forgot';
import { theme } from './src/constants';
import { withLegacyNavigation, navigationRef } from './src/navigation/legacyNavigation';
import DeckConstructorTabBar from './src/navigation/DeckConstructorTabBar';

const store = createStore(userReducer);

const RootStack = createNativeStackNavigator();
const AppStack = createNativeStackNavigator();
const AuthStack = createNativeStackNavigator();
const DeckTabs = createBottomTabNavigator();

const screen = (Component) => withLegacyNavigation(Component);

const Screens = {
  AuthLoading: screen(AuthLoadingScreen),
  HomePage: screen(HomePage),
  MainDeckDeckConstructor: screen(MainDeckDeckConstructor),
  ExtraDeckDeckConstructor: screen(ExtraDeckDeckConstructor),
  DuelingRoomPage: screen(DuelingRoomPage),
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
      tabBar={(props) => <DeckConstructorTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <DeckTabs.Screen name="MainDeckDeckConstructor" component={Screens.MainDeckDeckConstructor} />
      <DeckTabs.Screen name="TabsProfile" component={Screens.ExtraDeckDeckConstructor} />
    </DeckTabs.Navigator>
  );
}

const DeckConstructorPage = withLegacyNavigation(DeckConstructorTabs);

function AppFlow() {
  return (
    <AppStack.Navigator screenOptions={{ headerShown: false }}>
      <AppStack.Screen name="HomePage" component={Screens.HomePage} />
      <AppStack.Screen name="DeckConstructorPage" component={DeckConstructorPage} options={{ gestureEnabled: true }} />
      <AppStack.Screen name="DuelingRoomPage" component={Screens.DuelingRoomPage} options={{ gestureEnabled: false }} />
      <AppStack.Screen name="DraggableDuelingRoomPage" component={Screens.DraggableDuelingRoomPage} options={{ gestureEnabled: false }} />
    </AppStack.Navigator>
  );
}

function AuthFlow() {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerTitle: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: theme.colors.white },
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
          {/* Popups (react-native-popup-dialog) render here, above the screens. */}
          <RootSiblingParent>
          <NavigationContainer ref={navigationRef}>
            <RootStack.Navigator initialRouteName="AuthLoading" screenOptions={{ headerShown: false, animation: 'fade' }}>
              <RootStack.Screen name="AuthLoading" component={Screens.AuthLoading} />
              <RootStack.Screen name="App" component={AppFlow} />
              <RootStack.Screen name="Auth" component={AuthFlow} />
            </RootStack.Navigator>
          </NavigationContainer>
          </RootSiblingParent>
        </Provider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
