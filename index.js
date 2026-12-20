// Must come first: restores a StyleSheet constant that older libraries read when they load.
import './src/utils/styleSheetCompat';
import { registerRootComponent } from 'expo';

import './src/utils/webAlert';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
