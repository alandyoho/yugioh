import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Modal from '../components/AppModal';
import AppButton from '../ui/AppButton';
import { CardDrift, TerminalPanel } from '../ui/terminal';
import { colors, type } from '../ui/theme';
import { Logo } from '../components/AuthForm';
import TERMS from './terms';

const PAGES = [
  { words: 'Build your own decks', picture: require('../../assets/images/deckConstructor.jpeg') },
  { words: 'Use any card in the game', picture: require('../../assets/images/cardSearch.jpeg') },
  { words: 'Duel your friends', picture: require('../../assets/images/duelingRoom.jpeg') },
];

// The two halves of the loading picture slide apart, as on the home screen.
function Curtain() {
  const { width } = useWindowDimensions();
  const open = useRef(new Animated.Value(0)).current;
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const opening = Animated.timing(open, { toValue: 1, duration: 450, delay: 1000, useNativeDriver: true });
    opening.start(({ finished }) => finished && setGone(true));
    return () => opening.stop();
  }, []);
  if (gone) return null;
  const half = width / 2 + 2;
  const slide = (to) => ({ width: width / 2, transform: [{ translateX: open.interpolate({ inputRange: [0, 1], outputRange: [0, to] }) }] });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.curtain, styles.curtainLeft, slide(-half)]}>
        <Image source={require('../../assets/loadingGifAdvanced1.png')} style={styles.curtainPicture} />
      </Animated.View>
      <Animated.View style={[styles.curtain, styles.curtainRight, slide(half)]}>
        <Image source={require('../../assets/loadingGifAdvanced2.png')} style={styles.curtainPicture} />
      </Animated.View>
    </View>
  );
}

function Tour() {
  const { height } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const [page, setPage] = useState(0);
  return (
    <TerminalPanel contentStyle={styles.tour}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={(e) => width && setPage(Math.min(PAGES.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
        >
          {PAGES.map(({ words, picture }) => (
            <View key={words} style={{ width, alignItems: 'center' }}>
              <Image source={picture} resizeMode="contain" style={{ width: '100%', height: height * 0.4 }} />
              <Text style={[type.rowTitle, styles.words]}>{words}</Text>
            </View>
          ))}
        </ScrollView>
        <View style={styles.marks}>
          {PAGES.map(({ words }, i) => <View key={words} style={[styles.mark, i === page && styles.markOn]} />)}
        </View>
      </View>
    </TerminalPanel>
  );
}

function Terms({ visible, onClose }) {
  return (
    <Modal animationType="slide" visible={visible} onRequestClose={onClose}>
      <View style={styles.terms}>
        <TerminalPanel style={styles.termsPanel} contentStyle={styles.termsContent}>
          <Text accessibilityRole="header" style={type.heading}>Terms of Service</Text>
          <ScrollView style={styles.termsWords}>
            {TERMS.map((words) => <Text key={words} style={styles.term}>{words}</Text>)}
          </ScrollView>
          <AppButton title="I understand" onPress={onClose} />
        </TerminalPanel>
      </View>
    </Modal>
  );
}

export default function Welcome({ navigation }) {
  const [terms, setTerms] = useState(false);
  return (
    <View style={styles.page}>
      <CardDrift shade="ends" />
      <View style={styles.content}>
        <Logo />
        <Tour />
        <View style={styles.actions}>
          <AppButton title="Log In" onPress={() => navigation.navigate('Login')} />
          <AppButton title="Create Account" variant="secondary" onPress={() => navigation.navigate('SignUp')} />
          <AppButton title="Terms of service" variant="text" onPress={() => setTerms(true)} />
        </View>
      </View>
      <Terms visible={terms} onClose={() => setTerms(false)} />
      <Curtain />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.backdrop },
  content: { flex: 1, justifyContent: 'center', width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 32, paddingTop: 36 },
  tour: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 14 },
  words: { marginTop: 12, textAlign: 'center' },
  marks: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 12 },
  mark: { width: 18, height: 3, backgroundColor: colors.border },
  markOn: { backgroundColor: colors.accent },
  actions: { marginTop: 20, gap: 12 },
  curtain: { position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', backgroundColor: colors.surface },
  curtainLeft: { left: 0, alignItems: 'flex-end', borderRightWidth: 1, borderRightColor: colors.accent },
  curtainRight: { right: 0, alignItems: 'flex-start', borderLeftWidth: 1, borderLeftColor: colors.accent },
  curtainPicture: { width: 50, height: 100 },
  terms: { flex: 1, backgroundColor: colors.backdrop, paddingHorizontal: 16, paddingTop: 60, paddingBottom: 36 },
  termsPanel: { flex: 1 },
  termsContent: { flex: 1, padding: 18 },
  termsWords: { marginVertical: 14 },
  term: { fontSize: 14, lineHeight: 21, color: colors.textMuted, marginBottom: 12 },
});
