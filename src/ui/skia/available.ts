import { Platform, TurboModuleRegistry } from 'react-native';

/**
 * Whether this copy of the app has Skia built in. TestFlight builds up to 54 don't, and they run the
 * same updates: importing @shopify/react-native-skia there closes the app. So nothing imports it
 * directly. A file that does is only ever loaded with require(), after checking this.
 *
 * Once everyone has a build with Skia: raise runtimeVersion in app.json, and delete this and the
 * ...Views.tsx versions it falls back to.
 */
export const hasSkia = Platform.OS !== 'web' && TurboModuleRegistry.get('RNSkiaModule') != null;
