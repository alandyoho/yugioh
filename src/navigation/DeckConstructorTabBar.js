// Replaces react-native-multibar (which depended on react-navigation 3 internals).
// The buttons on either side switch between the main, extra and side deck tabs; the centre "+" button
// fans out three buttons that open the card search for monsters, spells or traps.
import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import Icon from '@expo/vector-icons/MaterialCommunityIcons';
import { colors } from '../ui/theme';

const ACTIONS = [
  { type: 'monsters', icon: 'alpha-m', dx: -70, dy: -60 },
  { type: 'spells', icon: 'alpha-s', dx: 0, dy: -95 },
  { type: 'traps', icon: 'alpha-t', dx: 70, dy: -60 },
];
const ACTIVE = colors.accent;
const INACTIVE = colors.textFaint;

export default function DeckConstructorTabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;

  const toggle = (next = !open) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setOpen(next);
    Animated.spring(progress, { toValue: next ? 1 : 0, useNativeDriver: true }).start();
  };

  const requestSearch = (type) => {
    toggle(false);
    const intoSide = state.routes[state.index].name === 'SideDeckDeckConstructor'; // cards go where you were
    // A fresh id per request, so the deck screen opens the search once per tap.
    navigation.navigate('MainDeckDeckConstructor', { requestingSearch: true, searchRequestId: Date.now(), type, intoSide, deactivateShaking: true });
  };

  const tab = (routeName, icon, label) => {
    const focused = state.routes[state.index].name === routeName;
    return (
      <TouchableOpacity style={styles.tab} onPress={() => navigation.navigate(routeName)} accessibilityRole="tab" accessibilityState={{ selected: focused }}>
        <Icon name={icon} size={24} color={focused ? ACTIVE : INACTIVE} />
        <Text style={[styles.label, { color: focused ? ACTIVE : INACTIVE }]}>{label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom }]}>
      <View style={styles.side}>
        {tab('MainDeckDeckConstructor', 'alpha-m-circle', 'Main')}
        {tab('TabsProfile', 'alpha-e-circle', 'Extra')}
      </View>
      <View style={styles.centre}>
        {ACTIONS.map(({ type, icon, dx, dy }) => (
          <Animated.View
            key={type}
            pointerEvents={open ? 'auto' : 'none'}
            style={[styles.action, {
              opacity: progress,
              transform: [
                { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
                { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
              ],
            }]}
          >
            <TouchableOpacity style={styles.actionButton} onPress={() => requestSearch(type)} accessibilityLabel={`Search ${type}`}>
              <Icon name={icon} size={25} color={colors.onAccent} />
            </TouchableOpacity>
          </Animated.View>
        ))}
        <TouchableOpacity style={styles.toggle} onPress={() => toggle()} accessibilityLabel="Search cards">
          <Animated.View style={{ transform: [{ rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '45deg'] }) }] }}>
            <Icon name="plus" size={24} color={colors.onAccent} />
          </Animated.View>
        </TouchableOpacity>
      </View>
      <View style={styles.side}>{tab('SideDeckDeckConstructor', 'swap-horizontal-circle', 'Side')}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, height: 64 },
  side: { flex: 1, flexDirection: 'row' },
  label: { fontSize: 11, fontWeight: '600', marginTop: 1 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 64 },
  centre: { width: 80, alignItems: 'center', justifyContent: 'center' },
  toggle: { width: 52, height: 52, borderRadius: 26, backgroundColor: ACTIVE, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  action: { position: 'absolute', top: 0 },
  actionButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: ACTIVE, alignItems: 'center', justifyContent: 'center' },
});
