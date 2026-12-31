import { Keyboard } from "react-native"
import { alertStack } from "./AlertLayer"

// The app's own questions and menus, in place of the phone's. Use these instead of React Native's Alert
// and ActionSheetIOS. They're drawn above everything, whatever window is open (AlertLayer.js).
//
//   Alert.alert(title, message, buttons, { cancelable, onDismiss })   the same arguments as React Native's
//   showMenu({ title, message, options, cancelButtonIndex, destructiveButtonIndex }, (index) => ...)
//                                                                     the same as ActionSheetIOS's
const DuelAlert = { alert: duelAlert }
export default DuelAlert

// Closed first, then answered, once.
function open({ dismiss, dismissOutside, ...alert }) {
    // The keyboard would cover it.
    Keyboard.dismiss()
    const close = (then) => { if (alertStack.remove(key) && then) then() }
    const key = alertStack.add({
        ...alert,
        onAnswer: (answer) => close(answer.onPress),
        onBack: () => { if (dismiss) close(dismiss) },
        onOutside: dismissOutside ? () => close(dismiss) : null,
    })
}

export function duelAlert(title, message, buttons, options = {}) {
    open({
        title, message,
        answers: buttons && buttons.length ? buttons : [{ text: "OK" }],
        dismiss: options.cancelable ? options.onDismiss || (() => { }) : null,
    })
}

export function showMenu({ title, message, options, cancelButtonIndex, destructiveButtonIndex }, callback) {
    const cancels = cancelButtonIndex !== undefined
    open({
        title, message, menu: true,
        answers: options.map((text, i) => ({
            text, style: i === cancelButtonIndex ? "cancel" : i === destructiveButtonIndex ? "destructive" : "default",
            onPress: () => callback(i),
        })),
        dismiss: cancels ? () => callback(cancelButtonIndex) : null,
        dismissOutside: cancels,
    })
}
