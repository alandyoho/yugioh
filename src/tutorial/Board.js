// What the lessons and the duel against Vex both draw on their boards, and how a fight looks.
import React, { useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FadeScaleImage } from '../ComplexComponents';
import { colors, type } from '../ui/theme';
import { DuelWindow, haptic, palette, terminalText } from '../ui/terminal';
import { resolveUri } from '../utils/cardImages';
import { CARD_ASPECT } from '../utils/cardSize';
import { windowSize } from '../utils/screenSize';
import { atkOf, CARDS } from './engine';
import { measure, pictureOf } from './Pieces';

// What's written under a monster on the field. Which number counts matters once positions do.
export const badgeOf = (m, positions) => (m.pos === 'set' ? 'Set' : m.pos === 'def' ? `DEF ${CARDS[m.k].def}` : `${positions ? 'ATK ' : ''}${m.boost === undefined ? CARDS[m.k].atk : atkOf(m)}`);

// extra: a few words next to the name.
export function LifePoints({ name, points, foe, extra }) {
  return (
    <View style={styles.life} accessible accessibilityLabel={`${name}: ${points} Life Points${extra ? `. ${extra}` : ''}`}>
      <Text style={styles.lifeName}>{name}{extra ? <Text style={styles.extra}>   {extra}</Text> : null}</Text>
      <Text style={[styles.lifePoints, { color: foe ? '#FF6B81' : palette.cyan }]}>{points} <Text style={styles.lp}>LP</Text></Text>
    </View>
  );
}

// A card read up close.
export function Reading({ k, onClose }) {
  const card = CARDS[k];
  const width = Math.min(230, windowSize().height * 0.27);
  return (
    <TouchableOpacity activeOpacity={1} style={styles.cover} onPress={onClose} accessibilityViewIsModal accessibilityLabel={card.sort ? `${card.name}. ${card.kind}. ${card.desc}` : `${card.name}. ${card.rank ? 'Rank' : 'Level'} ${card.rank || card.level}. ${card.atk} attack. ${card.def} defense. ${card.desc}`} accessibilityHint="Closes the card">
      <DuelWindow style={styles.window}>
        <FadeScaleImage source={pictureOf(k, '')} resizeMode="contain" style={{ width, height: width / CARD_ASPECT }} />
        <Text style={styles.cardName}>{card.name}</Text>
        <Text style={styles.faint}>{card.sort ? card.kind : `${card.rank ? 'Rank' : 'Level'} ${card.rank || card.level} · ${card.kind}${card.tuner ? ' · Tuner' : card.ritual ? ' · Ritual' : card.from ? ` · ${{ xyz: 'Xyz', synchro: 'Synchro', fusion: 'Fusion' }[card.from]} Monster` : ''}`}</Text>
        {card.sort ? <Text style={styles.finishText}>{card.desc}</Text> : (
          <View style={styles.stats}>
            <View style={styles.stat}><Text style={styles.statValue}>{card.atk}</Text><Text style={styles.faint}>ATK, for attacking</Text></View>
            <View style={styles.stat}><Text style={styles.statValue}>{card.def}</Text><Text style={styles.faint}>DEF, for defending</Text></View>
          </View>
        )}
        {card.from || card.effect || card.ritual ? <Text style={styles.finishText}>{card.desc}</Text> : null}
        <Text style={[styles.faint, { marginTop: 10 }]}>Tap to close</Text>
      </DuelWindow>
    </TouchableOpacity>
  );
}

/** The Spell or Trap being used, up close. */
export function UsedCard({ k }) {
  return k ? (
    <View pointerEvents="none" style={styles.shown} accessibilityLiveRegion="polite" accessibilityLabel={`${CARDS[k].name} is used`}>
      <Image source={{ uri: resolveUri(pictureOf(k, '').uri) }} resizeMode="contain" style={{ width: 190, height: 190 / CARD_ASPECT }} />
    </View>
  ) : null;
}

/** The Life Points just lost, floating up. hit: from useFight. */
export function HitNumber({ hit }) {
  return hit ? <Animated.Text pointerEvents="none" style={[styles.hit, hit.hurt === 'vex' ? styles.hitVex : styles.hitYou, hit.style]}>−{hit.damage}</Animated.Text> : null;
}

/** An attack's run at its target, and the number it leaves. zones, foes: refs to both rows' zones. */
export function useFight({ reduce, live, zones, foes }) {
  const lunge = useRef(new Animated.ValueXY()).current;
  const [fighting, setFighting] = useState(null); // 'mine-2' or 'foe-2', the one attacking
  const [hurt, setHit] = useState(null);
  const float = useRef(new Animated.Value(0)).current;
  const style = useMemo(() => ({ opacity: float.interpolate({ inputRange: [0, 0.12, 0.7, 1], outputRange: [0, 1, 1, 0] }), transform: [{ translateY: float.interpolate({ inputRange: [0, 1], outputRange: [8, -26] }) }] }), [float]);

  // who: 'mine' or 'foe'. The attacker runs at its target and comes back; then the numbers change.
  const fight = async (who, from, target) => {
    const [a, b] = await Promise.all([measure((who === 'mine' ? zones : foes).current[from]), measure(target)]);
    if (!a || !b || reduce !== false) return;
    const x = b.x + b.width / 2 - a.x - a.width / 2, y = b.y + b.height / 2 - a.y - a.height / 2;
    setFighting(`${who}-${from}`);
    const to = (value, duration, easing) => Animated.timing(lunge, { toValue: value, duration, easing, useNativeDriver: false });
    await new Promise((resolve) => Animated.sequence([to({ x: 0, y: who === 'mine' ? 14 : -14 }, 160, Easing.out(Easing.quad)), to({ x: x * 0.85, y: y * 0.85 }, 220, Easing.in(Easing.quad))]).start(resolve));
    haptic('rigid');
    await new Promise((resolve) => to({ x: 0, y: 0 }, 240, Easing.out(Easing.quad)).start(resolve));
    if (live.current) setFighting(null);
  };
  const showHit = (result) => {
    if (!result.hurt) return;
    setHit(result);
    float.setValue(0);
    Animated.timing(float, { toValue: 1, duration: 1300, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => live.current && setHit(null));
  };

  return { lunge, fighting, fight, showHit, hit: hurt && { ...hurt, style } };
}

export const boardStyles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.gridDeep },
  header: { zIndex: 21, flexDirection: 'row', alignItems: 'center', height: 50 },
  close: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center' },
  life: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 38, marginHorizontal: 12, paddingHorizontal: 12, backgroundColor: palette.base, borderWidth: 1, borderColor: palette.tileSide, borderRadius: 4 },
  lifeName: { fontFamily: terminalText.phase.fontFamily, fontSize: 16, fontWeight: '800', color: palette.text },
  lifePoints: { ...terminalText.value, fontSize: 21, lineHeight: 26 },
  lp: { fontSize: 13 },
  side: { marginTop: 8, marginHorizontal: 8, paddingTop: 24, paddingBottom: 12, borderRadius: 10, borderWidth: 1.5, borderColor: 'transparent' },
  sideSmall: { marginTop: 4, paddingTop: 20, paddingBottom: 4 },
  sideOpen: { borderColor: palette.cyan, backgroundColor: 'rgba(0, 243, 255, 0.12)' },
  drop: { position: 'absolute', left: 0, right: 0, top: 3, textAlign: 'center', fontSize: 14, fontWeight: '800', color: palette.text },
  row: { flexDirection: 'row', justifyContent: 'center' },
  onZone: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  talk: { flex: 1, justifyContent: 'center', zIndex: 3 },
  deck: { position: 'absolute', right: 8 },
  you: { marginTop: 14, flexDirection: 'row', alignItems: 'center' },
  end: { height: 44, paddingHorizontal: 16, marginRight: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 4, backgroundColor: palette.cyan },
  endOff: { opacity: 0.4 },
  endText: { fontSize: 15, fontWeight: '800', color: colors.onAccent },
  hand: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12, marginTop: 4 },
  hit: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 40, fontWeight: '900', color: '#FFFFFF', textShadowColor: palette.baseDeep, textShadowRadius: 8, textShadowOffset: { width: 0, height: 2 } },
  hitVex: { top: '19%' },
  hitYou: { top: '66%' },
  shown: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(4, 8, 20, 0.45)' },
  cover: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.overlay },
  window: { width: '86%', maxWidth: 380, alignItems: 'center', padding: 20 },
  cardName: { ...StyleSheet.flatten(type.heading), marginTop: 12 },
  faint: { fontSize: 14, color: colors.textMuted, textAlign: 'center' },
  stats: { flexDirection: 'row', marginTop: 12 },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { ...terminalText.value },
  finishPicture: { width: 132, height: 132, borderRadius: 8, marginBottom: 14 },
  finishText: { fontSize: 16, lineHeight: 22, color: colors.text, textAlign: 'center', marginTop: 8, marginBottom: 8 },
  finishButton: { alignSelf: 'stretch', marginTop: 10 },
  extra: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
});
const styles = boardStyles;
