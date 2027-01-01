import { SkiaViewNativeId } from '@shopify/react-native-skia/src/views/SkiaViewNativeId';
import { firstCanvasNumber } from '../../utils/canvasNumbers';

/**
 * Skia numbers its canvases from 1000 each time the code starts, but the phone remembers the numbers
 * that were closed until the app itself is closed, and throws away a drawing sent to one of those
 * before its canvas is on screen. So after a restart for an update, the home page's background stayed
 * blank. Each start gets numbers of its own instead. Backdrop.tsx loads this before any canvas.
 */
SkiaViewNativeId.current = firstCanvasNumber(Date.now());
