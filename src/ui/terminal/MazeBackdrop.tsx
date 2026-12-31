import type { ComponentType } from 'react';
import { hasSkia } from '../skia/available';

/**
 * The duel's and the deck pages' background: a lit blue grid with pulses running along its lines.
 * The pulses run only while the screen is in front, and not at all with Reduce Motion on.
 * `tiles`: with the board's floating zones above it (their shadows and lit front edges).
 */
export const MazeBackdrop: ComponentType<{ tiles?: boolean }> = hasSkia ? require('../skia/MazeBackdrop').MazeBackdrop : require('./MazeBackdropViews').MazeBackdrop;
