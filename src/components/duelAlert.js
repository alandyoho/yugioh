import React, { useEffect } from "react"
import { Alert, BackHandler, Dimensions, ScrollView, StyleSheet, Text, View } from "react-native"
import { colors } from "../ui/duelTheme"
import { DuelButton, DuelWindow, terminalText } from "../ui/terminal"
import { modalOpen } from "./AppModal"
import { portal } from "./Portal"

// Alert.alert(title, message, buttons, { cancelable, onDismiss }) in the duel's own look, with the same
// arguments and order of events. It's drawn above the whole app (Portal.js), so iOS can't drop it
// while another window closes. While a <Modal> is open, nothing can be drawn above that, so the phone's
// alert is used.
const DuelAlert = { alert: duelAlert }
export default DuelAlert

const VARIANT = { cancel: "text", destructive: "danger" }

export function duelAlert(title, message, buttons, options = {}) {
    if (modalOpen()) return Alert.alert(title, message, buttons, options)
    const answers = buttons && buttons.length ? buttons : [{ text: "OK" }]
    let key = null
    // Closed first, then answered, once: a double tap can't answer twice.
    const close = (then) => {
        if (key === null) return
        portal.remove(key)
        key = null
        if (then) then()
    }
    key = portal.add(<AlertWindow title={title} message={message} answers={answers}
        onAnswer={(answer) => close(answer.onPress)}
        onBack={() => { if (options.cancelable) close(options.onDismiss) }} />)
}

function AlertWindow({ title, message, answers, onAnswer, onBack }) {
    useEffect(() => {
        const back = BackHandler.addEventListener("hardwareBackPress", () => { onBack(); return true })
        return () => back.remove()
    }, [])
    // Cancel is always last, under the answers. The first answer that does something is the main one.
    const ordered = [...answers.filter(a => a.style !== "cancel"), ...answers.filter(a => a.style === "cancel")]
    const main = ordered.find(a => !a.style || a.style === "default")
    return (
        <View style={styles.layer} accessibilityViewIsModal testID="duel-alert">
            <DuelWindow style={styles.box} accessibilityRole="alert">
                {title ? <Text style={styles.title}>{title}</Text> : null}
                {message ? (
                    <ScrollView style={styles.scroll} contentContainerStyle={styles.words} alwaysBounceVertical={false}>
                        <Text style={styles.message}>{message}</Text>
                    </ScrollView>
                ) : null}
                {ordered.map((answer, i) => (
                    <DuelButton key={i} title={answer.text || "OK"} variant={VARIANT[answer.style] || (answer === main ? "primary" : "secondary")}
                        onPress={() => onAnswer(answer)} style={styles.button} />
                ))}
            </DuelWindow>
        </View>
    )
}

const styles = StyleSheet.create({
    // Above the response windows (1000), which can open while an alert is up.
    layer: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 1500, elevation: 1500, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "88%", maxWidth: 380, padding: 18 },
    title: { fontFamily: terminalText.phase.fontFamily, fontSize: 19, letterSpacing: 0.4, fontWeight: "800", color: colors.text, textAlign: "center" },
    scroll: { flexGrow: 0, maxHeight: Dimensions.get("window").height * 0.45, marginTop: 8 },
    words: { paddingBottom: 2 },
    message: { fontSize: 15, lineHeight: 20, color: colors.text, textAlign: "center" },
    button: { marginTop: 12 },
})
