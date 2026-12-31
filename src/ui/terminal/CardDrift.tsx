import type { ComponentType } from 'react';
import { hasSkia } from '../skia/available';
import type { Shade } from './driftLook';

/**
 * Glass cards tumbling slowly upward, behind the home and sign-in screens. They only move while their
 * screen is in front, and hold still for anyone with Reduce Motion on. `shade` says where the page's
 * text is, so the cards are darkened there: the middle, both ends, or everywhere behind a form.
 */
export const CardDrift: ComponentType<{ shade?: Shade }> = hasSkia ? require('../skia/CardDrift').CardDrift : require('./CardDriftViews').CardDrift;
