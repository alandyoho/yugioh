import React, { useCallback, useEffect, useSyncExternalStore } from "react"
import { BackHandler, Dimensions, ScrollView, StyleSheet, TouchableWithoutFeedback, View } from "react-native"
import { DuelText as Text } from "./NameText"
import { colors } from "../ui/duelTheme"
import { DuelButton, DuelWindow, terminalText } from "../ui/terminal"
import { createAlertStack, ROOT } from "../utils/alertStack"

// The app's questions and menus (duelAlert.js opens them). One layer is in the app (Portal.js) and one
// in every <Modal> (AppModal.js); only the one on top draws anything.
export const alertStack = createAlertStack()

const VARIANT = { cancel: "text", destructive: "danger" }
// Longer answers are sentences: normal letters, on as many lines as they need.
const LONG = 26

export default function AlertLayer({ window = ROOT }) {
    const alert = useSyncExternalStore(alertStack.subscribe, useCallback(() => alertStack.shownIn(window), [window]))
    if (!alert) return null
    const { key, ...rest } = alert
    return <AlertWindow key={key} {...rest} />
}

function AlertWindow({ title, message, answers, menu, onAnswer, onBack, onOutside }) {
    useEffect(() => {
        const back = BackHandler.addEventListener("hardwareBackPress", () => { onBack(); return true })
        return () => back.remove()
    }, [])
    // Cancel is always last, under the answers. A question's first plain answer is the main one; the
    // choices in a menu are equals.
    const choices = answers.filter(a => a.style !== "cancel")
    const cancels = answers.filter(a => a.style === "cancel")
    const main = menu ? null : (choices.find(a => !a.style || a.style === "default") || null)
    const button = (answer, i) => (
        <DuelButton key={i} title={answer.text || "OK"} sentence={(answer.text || "").length > LONG}
            variant={VARIANT[answer.style] || (answer === main ? "primary" : "secondary")}
            onPress={() => onAnswer(answer)} style={styles.button} />
    )
    return (
        <View style={styles.layer} accessibilityViewIsModal testID="duel-alert">
            {onOutside ? (
                <TouchableWithoutFeedback onPress={onOutside} accessibilityLabel="Close">
                    <View style={StyleSheet.absoluteFill} />
                </TouchableWithoutFeedback>
            ) : null}
            <DuelWindow style={styles.box} accessibilityRole={menu ? "menu" : "alert"}>
                {title ? <Text style={styles.title}>{title}</Text> : null}
                {message ? (
                    <ScrollView style={styles.scroll} contentContainerStyle={styles.words} alwaysBounceVertical={false}>
                        <Text style={styles.message}>{message}</Text>
                    </ScrollView>
                ) : null}
                <ScrollView style={[styles.answers, menu && !message && styles.menu]} alwaysBounceVertical={false}>{choices.map(button)}</ScrollView>
                {cancels.map(button)}
            </DuelWindow>
        </View>
    )
}

const { height } = Dimensions.get("window")
const styles = StyleSheet.create({
    // Above the popups and response windows (1000), which can open while an alert is up.
    layer: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 1500, elevation: 1500, backgroundColor: colors.overlay, justifyContent: "center", alignItems: "center" },
    box: { width: "88%", maxWidth: 380, padding: 18 },
    title: { fontFamily: terminalText.phase.fontFamily, fontSize: 19, letterSpacing: 0.4, fontWeight: "800", color: colors.text, textAlign: "center" },
    scroll: { flexGrow: 0, maxHeight: height * 0.38, marginTop: 8 },
    words: { paddingBottom: 2 },
    message: { fontSize: 15, lineHeight: 20, color: colors.text, textAlign: "center" },
    answers: { flexGrow: 0, maxHeight: height * 0.42 },
    menu: { maxHeight: height * 0.6 },
    button: { marginTop: 12 },
})
