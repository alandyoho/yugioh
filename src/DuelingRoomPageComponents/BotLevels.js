import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DuelButton, palette } from '../ui/terminal';

// How well the practice bot plays (server/scripts/duel-bot.js).
const LEVELS = [
    { id: 'easy', title: 'Easy' },
    { id: 'normal', title: 'Normal' },
    { id: 'hard', title: 'Hard' },
];

// "Play against the bot", while a room waits for an opponent.
//   onPick(level); starting: the level being started, or false; joining: the bot is on its way
export default function BotLevels({ onPick, starting, joining }) {
    return (
        <View style={styles.box}>
            <Text style={styles.heading}>{joining ? 'Bot is joining...' : 'Or play against the bot'}</Text>
            <View style={styles.row}>
                {LEVELS.map(({ id, title }) => (
                    <DuelButton key={id} title={title} size="small" variant="secondary" style={styles.level}
                        onPress={() => onPick(id)} loading={starting === id} disabled={!!starting || !!joining}
                        accessibilityLabel={`Play against the bot, ${title}`} />
                ))}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    box: { marginTop: 18, alignItems: 'center' },
    heading: { color: palette.text, fontSize: 16, marginBottom: 10 },
    row: { flexDirection: 'row', gap: 10 },
    level: { minWidth: 96 },
});
