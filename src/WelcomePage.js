import React, { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Icon from '@expo/vector-icons/Feather';
import { connect } from 'react-redux';
import { updateUser } from '../backend/methods';
import { LESSONS } from './tutorial/lessons';
import Speech, { TapAnywhere } from './tutorial/Speech';
import AppButton from './ui/AppButton';
import { colors } from './ui/theme';
import { MazeBackdrop, palette } from './ui/terminal';
import { shown as nameOf } from './utils/playerNames';
import useReduceMotion from './utils/useReduceMotion';

const juno = (mood, say) => ({ who: 'juno', mood, say });

// Where the Tutorial is: the top of the menu, as it looks on the home page.
function MenuPicture() {
  const row = (icon, label, lit) => (
    <View style={[styles.row, lit && styles.rowLit]}>
      <Icon name={icon} size={20} color={lit ? palette.cyan : colors.textMuted} />
      <Text style={[styles.rowText, lit && styles.rowTextLit]}>{label}</Text>
    </View>
  );
  return (
    <View style={styles.menu} accessible accessibilityLabel="The menu, with Duel-lingo between Friends and Preferences">
      <View style={styles.menuButton}><Icon name="menu" size={22} color="#FFFFFF" /></View>
      <View style={styles.rows}>
        {row('users', 'Friends')}
        {row('book-open', 'Duel-lingo', true)}
        {row('settings', 'Preferences')}
      </View>
    </View>
  );
}

/**
 * A new player's first screen (utils/newPlayer.js says who): Juno says hello, then it's Lesson 1 or
 * the app. The home page is already open underneath.
 */
function WelcomePage({ navigation, user }) {
  const reduce = useReduceMotion();
  const speech = useRef(null);
  const [stage, setStage] = useState('hello'); // then 'choose', then 'skipped'
  const line = useMemo(() => ({
    hello: juno('joy', `Hey, ${nameOf(user.username)}! I’m Juno. Good to meet you.`),
    choose: juno('calm', 'New to dueling? I’ll teach you. Lesson 1 is short, and you’ll win your first fight.'),
    skipped: juno('hint', 'No problem! When you want a lesson, open the menu at the top left and tap Duel-lingo.'),
  }[stage]), [stage, user.username]);

  // Once they've chosen, they aren't greeted again. If it can't be saved, Juno says hello next time.
  const met = () => updateUser(user.username, { greeted: true });
  const learn = () => {
    met();
    // Closing the lesson shows the skill tree, and then the home page.
    const home = navigation.getState().routes[0];
    navigation.reset({ index: 2, routes: [home, { name: 'TutorialPage', params: { fromLesson: true } }, { name: 'LessonPage', params: { lesson: LESSONS[0].id } }] });
  };
  const skip = () => { met(); setStage('skipped'); };

  const onNext = stage === 'hello' ? () => setStage('choose') : null;
  return (
    <View style={styles.page}>
      <MazeBackdrop />
      <SafeAreaView style={styles.inside}>
        <View style={styles.talk}><Speech ref={speech} line={line} onNext={onNext} reduce={reduce} large /></View>
        <View style={styles.actions}>
          {stage === 'choose' ? (
            <>
              <AppButton title="Start Lesson 1" icon="play" onPress={learn} />
              <AppButton title="Skip for Now" variant="secondary" onPress={skip} />
              <Text style={styles.later}>You can always find Duel-lingo in the menu.</Text>
            </>
          ) : null}
          {stage === 'skipped' ? (
            <>
              <MenuPicture />
              <AppButton title="Go to Home" onPress={() => navigation.goBack()} />
            </>
          ) : null}
        </View>
      </SafeAreaView>
      {onNext ? <TapAnywhere speech={speech} /> : null}
    </View>
  );
}

export default connect(({ user }) => ({ user }))(WelcomePage);

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.gridDeep },
  inside: { flex: 1, justifyContent: 'center', paddingHorizontal: 20 },
  talk: { width: '100%', maxWidth: 440, alignSelf: 'center' },
  // Always the same height, so Juno doesn't move when the buttons appear.
  actions: { height: 250, width: '100%', maxWidth: 440, alignSelf: 'center', paddingTop: 24, gap: 12 },
  later: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: palette.text, textAlign: 'center', marginTop: 4 },
  menu: { flexDirection: 'row', gap: 12, padding: 12, backgroundColor: palette.base, borderWidth: 1, borderColor: palette.zoneLine },
  menuButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.baseDeep },
  rows: { flex: 1 },
  row: { height: 38, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10 },
  rowLit: { backgroundColor: '#0A4A63', borderWidth: 1.5, borderColor: palette.cyan },
  rowText: { fontSize: 16, fontWeight: '600', color: colors.textMuted },
  rowTextLit: { color: '#FFFFFF' },
});
