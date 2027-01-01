import React from "react"
import { View, StyleSheet, Dimensions, ScrollView } from "react-native"
import { DuelText as Text } from "../components/NameText"
import ScreenOverlay from "./ScreenOverlay"
import { colors } from '../ui/duelTheme';
import { DuelButton, DuelWindow } from '../ui/terminal';

// A question with a few answers (Dupe Frog's "Its effect: ...", which position to Summon in). Drawn by
// the app, not as an iOS alert: iOS drops an alert opened while another window is closing, without a
// word, and the question was never seen.
export default function ChoiceDialog({ pick, onAnswer, onMinimize }) {
    if (!pick) return null
    const { title, message, answers, cancel = true } = pick
    return (
        <ScreenOverlay>
            <View style={styles.dim}>
                <DuelWindow style={styles.box} accessibilityRole="alert">
                    <Text style={styles.title}>{title}</Text>
                    <ScrollView style={{ maxHeight: Dimensions.get("window").height * 0.6 }}>
                        {!!message && <Text style={styles.message}>{message}</Text>}
                        {answers.map((text, i) => (
                            <DuelButton key={i} variant="secondary" sentence title={text} onPress={() => onAnswer(i)} style={styles.button} />
                        ))}
                    </ScrollView>
                    {onMinimize ? <DuelButton variant="text" title="View the Board" onPress={onMinimize} style={styles.button} /> : null}
                    {cancel && (
                        <DuelButton variant="text" title="Cancel" onPress={() => onAnswer(null)} style={styles.button} />
                    )}
                </DuelWindow>
            </View>
        </ScreenOverlay>
    )
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "88%", maxWidth: 380, padding: 16 },
    title: { fontSize: 18, fontWeight: "800", color: colors.text, textAlign: "center" },
    message: { fontSize: 15, color: colors.text, textAlign: "center", marginTop: 8 },
    button: { marginTop: 10 },
})
