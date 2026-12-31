// The lesson board's parts: a zone, a card you can drag, tap or hold, and the finger that shows a move.
import React, { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { serverFileUrl } from '../../backend/client';
import { FadeScaleImage } from '../ComplexComponents';
import { ALL_CORNERS, chamferPath, haptic, palette } from '../ui/terminal';
import { TILE_CUT } from '../ui/terminal/BoardFloor';
import { Glow } from '../ui/terminal/Glow';
import { CARD_ASPECT } from '../utils/cardSize';
import { windowSize } from '../utils/screenSize';
import { CARDS, PHASES } from './engine';

const TOKEN = require('../../assets/token_card.jpg');
export const pictureOf = (k, size = '_small') => (CARDS[k].token ? TOKEN : { uri: serverFileUrl(`${CARDS[k].id}${size}.jpg`) });

// A lesson has one row of five zones a side, so they're bigger than a duel's seven across.
const GAP = 8;
// With Spell & Trap Zones there are four rows to fit (small).
export const lessonTile = (small) => {
  const { width, height } = windowSize();
  const tall = Math.min(height * (!small ? 0.125 : height < 740 ? 0.076 : 0.084), 130, ((width - 24) / 5 - GAP) / CARD_ASPECT);
  return { width: tall * CARD_ASPECT, height: tall, inset: GAP / 2 };
};

// Where a view is in the window.
export const measure = (ref) => new Promise((resolve) => {
  if (!ref || !ref.measureInWindow) resolve(null);
  else ref.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
});
export const holds = (box, x, y, slack = 6) => !!box && x >= box.x - slack && x <= box.x + box.width + slack && y >= box.y - slack && y <= box.y + box.height + slack;

// A raised tile, like the duel's. bad: a move that isn't allowed was just tried here.
export const Zone = forwardRef(function Zone({ children, open, bad, onPress, label, small }, ref) {
  const tile = lessonTile(small);
  const side = useMemo(() => chamferPath(tile.width, tile.height, TILE_CUT, ALL_CORNERS), [tile.width, tile.height]);
  const line = open ? 2 : 1.2;
  const face = chamferPath(tile.width, tile.height, TILE_CUT, ALL_CORNERS, line / 2);
  return (
    <View
      ref={ref}
      collapsable={false}
      style={{ width: tile.width + GAP, height: tile.height + GAP }}
      accessible={!!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={label}
      onStartShouldSetResponder={() => !!onPress}
      onResponderRelease={onPress}
      onAccessibilityTap={onPress}
    >
      <Svg pointerEvents="none" style={{ position: 'absolute', left: tile.inset, top: tile.inset }} width={tile.width} height={tile.height + 9}>
        <Path d={side} translateY={7} fill={palette.baseDeep} fillOpacity={0.4} />
        <Path d={side} translateY={3.5} fill={palette.tileSide} />
        <Path d={face} fill={open ? '#0A4A63' : palette.tile} fillOpacity={0.96} stroke={open ? palette.cyan : palette.zoneLine} strokeWidth={line} />
      </Svg>
      {open ? <View pointerEvents="none" style={{ position: 'absolute', left: tile.inset, top: tile.inset }}><Glow d={face} color={palette.cyan} width={tile.width} height={tile.height} /></View> : null}
      {bad ? (
        <Svg pointerEvents="none" style={{ position: 'absolute', left: tile.inset, top: tile.inset }} width={tile.width} height={tile.height}>
          <Path d={side} fill={palette.critical} fillOpacity={0.28} stroke={palette.critical} strokeWidth={3} />
        </Svg>
      ) : null}
      {children}
    </View>
  );
});

const SHORT = { draw: 'DP', standby: 'SP', main1: 'M1', battle: 'BP', main2: 'M2', end: 'EP' };
export const PHASE_NAME = { draw: 'Draw Phase', standby: 'Standby Phase', main1: 'Main Phase 1', battle: 'Battle Phase', main2: 'Main Phase 2', end: 'End Phase' };

/** Where you are in your turn, like the duel's own bar. off: it's Vex's turn. */
export function PhaseBar({ phase, first, off }) {
  return (
    <View style={[styles.phases, off && { opacity: 0.4 }]} accessible accessibilityLabel={off ? 'Vex’s turn' : PHASE_NAME[phase]}>
      {PHASES.map((p, i) => {
        const now = p === phase && !off, past = i < PHASES.indexOf(phase);
        return (
          <View key={p} style={[styles.phase, first && (p === 'battle' || p === 'main2') && { opacity: 0.35 }]}>
            <Text style={[styles.phaseText, now && { color: palette.cyan }]}>{SHORT[p]}</Text>
            <View style={[styles.phaseLine, (now || past) && { backgroundColor: now ? palette.cyan : palette.electric }]} />
          </View>
        );
      })}
    </View>
  );
}

/** Your Deck, or your Extra Deck, with how many cards are left in it. open: its cards are being shown. */
export const DeckPile = forwardRef(function DeckPile({ count, width, height, onPress, disabled, name = 'Deck', open }, ref) {
  return (
    <TouchableOpacity ref={ref} onPress={onPress} disabled={disabled} activeOpacity={0.7} style={{ width, height }}
      accessibilityRole="button" accessibilityLabel={`Your ${name}, ${count} ${count === 1 ? 'card' : 'cards'}`} accessibilityState={{ disabled: !!disabled, expanded: open }}>
      <Face faceDown picked={open} />
      <View pointerEvents="none" style={styles.badge}><Text style={styles.badgeText}>{name === 'Deck' ? count : `Extra ${count}`}</Text></View>
    </TouchableOpacity>
  );
});

const HOLD = 380;

/**
 * A card. onDrop(x, y) gets where it was let go, in the window; onTap and onHold are the other two
 * touches. under: how many Xyz Materials it has. `move` is an Animated.ValueXY the lesson uses to send it into a fight.
 */
export const LessonCard = forwardRef(function LessonCard({ k, width, height, picked, faceDown, turned, badge, atk, under, label, onTurn, move, disabled, onDrop, onTap, onHold, onLift, style }, ref) {
  const drag = useRef(new Animated.ValueXY()).current;
  const [lifted, setLifted] = useState(false);
  const now = useRef({});
  now.current = { disabled, onDrop, onTap, onHold, onLift };
  const pan = useMemo(() => {
    let held = null, dragging = false, read = false;
    const stop = () => { clearTimeout(held); held = null; };
    const settle = () => { stop(); drag.setValue({ x: 0, y: 0 }); setLifted(false); if (dragging) now.current.onLift?.(false); dragging = false; };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !now.current.disabled,
      onMoveShouldSetPanResponder: () => !now.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragging = false; read = false;
        held = setTimeout(() => { read = true; haptic('light'); now.current.onHold?.(); }, HOLD);
      },
      onPanResponderMove: (_e, g) => {
        if (read) return;
        if (!dragging && Math.hypot(g.dx, g.dy) > 7) { stop(); dragging = true; setLifted(true); now.current.onLift?.(true); }
        if (dragging) drag.setValue({ x: g.dx, y: g.dy });
      },
      onPanResponderRelease: (_e, g) => {
        const was = dragging;
        settle();
        if (was) now.current.onDrop?.(g.moveX, g.moveY);
        else if (!read) now.current.onTap?.();
      },
      onPanResponderTerminate: settle,
    });
  }, [drag]);
  const card = CARDS[k];
  return (
    <Animated.View
      ref={ref}
      collapsable={false}
      {...pan.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label || (faceDown ? `${card.name}, face-down` : card.sort ? `${card.name}, ${card.kind}` : `${card.name}, ${atk ?? card.atk} attack, ${card.def} defense${under === undefined ? '' : `, ${under} ${under === 1 ? 'material' : 'materials'}`}${turned ? ', in Defense Position' : ''}`)}
      accessibilityHint="Selects it. Double-tap and hold to read it."
      accessibilityState={{ selected: !!picked }}
      onAccessibilityTap={() => !disabled && onTap?.()}
      // Its position is changed with a double-tap, which VoiceOver uses for something else.
      accessibilityActions={onTurn ? [{ name: 'turn', label: 'Change position' }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'turn' && !disabled && onTurn?.()}
      style={[{ width, height, zIndex: lifted ? 20 : 1, transform: [...drag.getTranslateTransform(), ...(move ? move.getTranslateTransform() : []), { scale: lifted ? 1.12 : 1 }] }, style]}
    >
      {/* Sideways it has to fit the same zone, so it's smaller. */}
      <View style={[{ flex: 1 }, turned && { transform: [{ rotate: '90deg' }, { scale: (width / height) * 1.1 }] }]}><Face k={k} faceDown={faceDown} picked={picked} /></View>
      {badge ? <View pointerEvents="none" style={styles.badge}><Text style={styles.badgeText} numberOfLines={1}>{badge}</Text></View> : null}
      {under !== undefined ? <View pointerEvents="none" style={styles.under}><Text style={styles.underText}>{under}</Text></View> : null}
    </Animated.View>
  );
});

function Face({ k, faceDown, picked }) {
  return (
    <View style={[styles.face, picked && styles.picked]}>
      {faceDown ? <View style={styles.back}><View style={styles.backEye} /></View> : <FadeScaleImage source={pictureOf(k)} resizeMode="cover" style={{ flex: 1, width: null, height: null }} />}
    </View>
  );
}

const FINGER = 'M20 6c5-3 10 0 10 6v18c2-4 9-4 10 1 3-3 8-1 9 3 4-2 8 1 8 6v10c0 12-8 20-19 20-9 0-14-4-18-11L8 43c-3-5 3-10 8-6l3 4V12c0-3 0-5 1-6z';

// The way from one spot to another, bowed to one side.
const bendOf = (from, to) => ({ x: (from.x + to.x) / 2 + 36, y: (from.y + to.y) / 2 });

/** The arrow from a card to where it goes. */
export function Arrow({ from, to }) {
  const bend = bendOf(from, to);
  const angle = Math.atan2(to.y - bend.y, to.x - bend.x);
  const wing = (turn) => `${to.x - 17 * Math.cos(angle + turn)} ${to.y - 17 * Math.sin(angle + turn)}`;
  const line = `M${from.x} ${from.y}Q${bend.x} ${bend.y} ${to.x} ${to.y}`, tip = `M${wing(0.6)}L${to.x} ${to.y}L${wing(-0.6)}`;
  return (
    <Svg pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 2 }]}>
      <Path d={line + tip} fill="none" stroke={palette.baseDeep} strokeWidth={11} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={line} fill="none" stroke={palette.cyan} strokeWidth={5} strokeLinecap="round" strokeDasharray={[11, 11]} />
      <Path d={tip} fill="none" stroke={palette.cyan} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const Hand = () => (
  <Svg width={54} height={65} viewBox="0 0 60 72" style={styles.finger}>
    <Path d={FINGER} fill="#FFFFFF" stroke={palette.base} strokeWidth={3.5} strokeLinejoin="round" />
    <Path d="M30 30v10M40 32v9M49 35v7" stroke={palette.base} strokeWidth={2.5} strokeLinecap="round" />
  </Svg>
);

/** A finger that keeps tapping one spot, once or twice. */
export function TapFinger({ at, twice, reduce }) {
  const time = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    time.setValue(0);
    if (reduce !== false) return undefined;
    const run = Animated.loop(Animated.timing(time, { toValue: 1, duration: 1900, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    run.start();
    return () => run.stop();
  }, [reduce, time]);
  const beats = twice ? { inputRange: [0, 0.3, 0.38, 0.46, 0.54, 0.62, 1], down: [0, 0, 1, 0, 1, 0, 0] } : { inputRange: [0, 0.35, 0.45, 0.55, 1], down: [0, 0, 1, 0, 0] };
  const move = (up, down) => time.interpolate({ inputRange: beats.inputRange, outputRange: beats.down.map((d) => (d ? down : up)) });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.spot, { left: at.x, top: at.y }]}>
        <Animated.View style={[styles.ripple, { opacity: move(0, 0.9), transform: [{ scale: move(0.4, 1) }] }]} />
        <Animated.View style={{ transform: [{ translateY: move(12, 0) }, { scale: move(1, 0.9) }] }}><Hand /></Animated.View>
      </View>
    </View>
  );
}

/** A finger that keeps dragging a see-through card along the arrow. */
export function Finger({ k, from, to, reduce }) {
  const time = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce !== false) { time.setValue(0.75); return undefined; }
    time.setValue(0);
    const run = Animated.loop(Animated.timing(time, { toValue: 1, duration: 2400, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    run.start();
    return () => run.stop();
  }, [reduce, time]);
  const { x, y } = useMemo(() => {
    const steps = Array.from({ length: 13 }, (_, i) => i / 12);
    const bend = bendOf(from, to);
    const at = (t, axis) => (1 - t) ** 2 * from[axis] + 2 * t * (1 - t) * bend[axis] + t ** 2 * to[axis];
    // Rest on the card, drag, rest on the target.
    const range = [0, 0.2, ...steps.map((t) => 0.2 + 0.45 * t).slice(1), 1];
    const along = (axis) => [at(0, axis), at(0, axis), ...steps.slice(1).map((t) => at(t * t * (3 - 2 * t), axis)), to[axis]];
    return { x: { inputRange: range, outputRange: along('x') }, y: { inputRange: range, outputRange: along('y') } };
  }, [from, to]);
  const opacity = time.interpolate({ inputRange: [0, 0.1, 0.8, 0.92, 1], outputRange: [0, 1, 1, 0, 0] });
  const place = [{ translateX: time.interpolate(x) }, { translateY: time.interpolate(y) }];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.spot, { opacity, transform: place }]}>
        <View style={styles.ghost}><Face k={k} /></View>
        <Hand />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  phases: { flexDirection: 'row', gap: 4, marginHorizontal: 12, marginTop: 7 },
  phase: { flex: 1, alignItems: 'center', gap: 2 },
  phaseText: { fontSize: 12, lineHeight: 14, fontWeight: '800', color: palette.text },
  phaseLine: { alignSelf: 'stretch', height: 3, borderRadius: 1.5, backgroundColor: palette.telemetry },
  face: { flex: 1, borderRadius: 3, overflow: 'hidden', backgroundColor: palette.base },
  picked: { borderWidth: 2.5, borderColor: palette.cyan },
  back: { flex: 1, backgroundColor: '#7A3B12', borderWidth: 2, borderColor: '#E3B45F', alignItems: 'center', justifyContent: 'center' },
  backEye: { width: '46%', aspectRatio: 1.5, borderRadius: 20, backgroundColor: palette.base, borderWidth: 2, borderColor: '#E3B45F' },
  badge: { position: 'absolute', left: -7, right: -7, bottom: -7, paddingVertical: 1, borderRadius: 3, backgroundColor: palette.baseDeep, borderWidth: 1, borderColor: palette.zoneLine },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: '800', textAlign: 'center', color: palette.text, fontVariant: ['tabular-nums'] },
  under: { position: 'absolute', right: -8, top: -8, minWidth: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.amber },
  underText: { fontSize: 13, lineHeight: 16, fontWeight: '900', color: palette.baseDeep },
  spot: { position: 'absolute', left: 0, top: 0 },
  ripple: { position: 'absolute', left: -24, top: -24, width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: palette.cyan },
  ghost: { position: 'absolute', left: -30, top: -44, width: 60, height: 87, opacity: 0.7 },
  finger: { position: 'absolute', left: -14, top: -2 },
});
