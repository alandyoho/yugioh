// Over-the-air updates from the game server (server/src/updates.js), for the TestFlight app.
// On launch, expo-updates waits up to 3 s for a newer update (app.json "updates"). This also
// checks whenever the app comes back to the screen, downloads a newer update in the background,
// and offers a restart (UpdateBanner): nothing restarts by itself, so a duel is never cut off.
// In Expo Go and on the web, updates are off and none of this does anything.
import React, { useEffect, useState } from "react"
import { AppState, View, Text, TouchableOpacity, StyleSheet } from "react-native"
import * as Updates from "expo-updates"
import { colors } from "../ui/theme"
import { DuelWindow } from "../ui/terminal"

const enabled = () => { try { return !!Updates.isEnabled } catch { return false } }

// "Updated Dec 25, 7:42 PM", or "Built-in code" before the first update (or with updates off).
export function codeVersion() {
    if (!enabled()) return "Development version"
    if (Updates.isEmbeddedLaunch || !Updates.createdAt) return "Built-in code"
    const when = new Date(Updates.createdAt)
    const date = when.toLocaleDateString(undefined, { month: "short", day: "numeric" })
    const time = when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    return `Updated ${date}, ${time}`
}

let checking = false
// Downloads a newer update if there is one; resolves true when one is ready to run.
export async function fetchNewerUpdate() {
    if (!enabled() || checking) return false
    checking = true
    try {
        const check = await Updates.checkForUpdateAsync()
        if (!check.isAvailable) return false
        const fetched = await Updates.fetchUpdateAsync()
        return !!fetched.isNew
    } catch {
        // The server can't be reached: keep the code this phone has.
        return false
    } finally {
        checking = false
    }
}

export function UpdateBanner() {
    const [ready, setReady] = useState(false)
    useEffect(() => {
        if (!enabled()) return undefined
        let last = 0
        const check = () => {
            // Not more than once a minute (coming back to the app often).
            if (Date.now() - last < 60000) return
            last = Date.now()
            fetchNewerUpdate().then((isNew) => { if (isNew) setReady(true) })
        }
        check()
        const sub = AppState.addEventListener("change", (next) => { if (next === "active") check() })
        return () => sub.remove()
    }, [])
    if (!ready) return null
    return (
        <View pointerEvents="box-none" style={styles.holder}>
            <DuelWindow style={styles.banner} cut={8} accessibilityLiveRegion="polite">
                <Text style={styles.text}>A new version of the app is ready.</Text>
                <TouchableOpacity onPress={() => setReady(false)} style={styles.button} accessibilityRole="button">
                    <Text style={styles.later}>Later</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => Updates.reloadAsync().catch(() => setReady(false))} style={styles.button} accessibilityRole="button">
                    <Text style={styles.restart}>Restart</Text>
                </TouchableOpacity>
            </DuelWindow>
        </View>
    )
}

const styles = StyleSheet.create({
    holder: { position: "absolute", left: 0, right: 0, bottom: 24, alignItems: "center", zIndex: 2000, elevation: 2000 },
    banner: { flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 6, paddingVertical: 6, marginHorizontal: 12 },
    text: { color: colors.text, fontSize: 15, fontWeight: "600", flexShrink: 1, marginRight: 4 },
    button: { paddingHorizontal: 10, paddingVertical: 8 },
    later: { color: colors.textMuted, fontSize: 15, fontWeight: "600" },
    restart: { color: colors.accent, fontSize: 15, fontWeight: "700" },
})
