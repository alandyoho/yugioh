// Which open question is shown, and where. Every window opened as a <Modal> is a layer of its own on
// the phone, and nothing outside it can be drawn above it. So the newest question is drawn by the
// window on top: the last <Modal> that opened, or the app itself (ROOT). When that window closes, the
// question moves to the next one down, so closing a window never takes a question with it.
export const ROOT = "root"

export function createAlertStack() {
    let nextKey = 1
    let alerts = []
    let windows = []
    const listeners = new Set()
    const changed = () => listeners.forEach(l => l())
    return {
        add(alert) {
            const key = nextKey++
            alerts = [...alerts, { ...alert, key }]
            changed()
            return key
        },
        // True the first time only: a double tap can't answer twice.
        remove(key) {
            const left = alerts.filter(a => a.key !== key)
            if (left.length === alerts.length) return false
            alerts = left
            changed()
            return true
        },
        // A window is on screen. Returns what to call when it closes.
        opened(window) {
            windows = [...windows.filter(w => w !== window), window]
            changed()
            return () => {
                if (!windows.includes(window)) return
                windows = windows.filter(w => w !== window)
                changed()
            }
        },
        // The question this window draws now, or null.
        shownIn(window) {
            const top = windows.length ? windows[windows.length - 1] : ROOT
            return window === top && alerts.length ? alerts[alerts.length - 1] : null
        },
        subscribe(listener) {
            listeners.add(listener)
            return () => listeners.delete(listener)
        },
    }
}
