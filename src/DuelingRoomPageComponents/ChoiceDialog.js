import React from "react"
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, ScrollView } from "react-native"
import ScreenOverlay from "./ScreenOverlay"
import { colors, radius } from '../ui/theme';

// A question with a few answers (Dupe Frog's "Its effect: ...", which position to Summon in). Drawn by
// the app, not as an iOS alert: iOS drops an alert opened while another window is closing, without a
// word, and the question was never seen.
export default function ChoiceDialog({ pick, onAnswer }) {
    if (!pick) return null
    const { title, message, answers, cancel = true } = pick
    return (
        <ScreenOverlay>
            <View style={styles.dim}>
                <View style={styles.box} accessibilityRole="alert">
                    <Text style={styles.title}>{title}</Text>
                    <ScrollView style={{ maxHeight: Dimensions.get("window").height * 0.6 }}>
                        {!!message && <Text style={styles.message}>{message}</Text>}
                        {answers.map((text, i) => (
                            <TouchableOpacity key={i} accessibilityRole="button" onPress={() => onAnswer(i)} style={[styles.button, styles.primary]}>
                                <Text style={styles.primaryText}>{text}</Text>
                            </TouchableOpacity>
                        ))}
                    </ScrollView>
                    {cancel && (
                        <TouchableOpacity accessibilityRole="button" onPress={() => onAnswer(null)} style={styles.button}>
                            <Text style={styles.cancelText}>Cancel</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>
        </ScreenOverlay>
    )
}

const styles = StyleSheet.create({
    dim: { flex: 1, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "88%", maxWidth: 380, backgroundColor: colors.white, borderRadius: radius.card, padding: 16 },
    title: { fontSize: 18, fontWeight: "800", color: colors.text, textAlign: "center" },
    message: { fontSize: 15, color: colors.text, textAlign: "center", marginTop: 8 },
    button: { marginTop: 10, borderRadius: radius.control, minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, justifyContent: "center", alignItems: "center" },
    primary: { backgroundColor: colors.accent },
    primaryText: { color: colors.white, fontSize: 16, fontWeight: "700", textAlign: "center" },
    cancelText: { color: colors.textMuted, fontSize: 16, fontWeight: "700" },
})
