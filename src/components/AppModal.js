import React, { useEffect } from "react"
import { Modal } from "react-native"

// A <Modal> that's counted while it's open. It's a window of its own on the phone, so nothing the app
// draws can appear above it: duelAlert (duelAlert.js) checks here and uses the phone's alert instead.
let open = 0
export const modalOpen = () => open > 0

export default function AppModal(props) {
    const visible = props.visible !== false
    useEffect(() => {
        if (!visible) return undefined
        open += 1
        return () => { open -= 1 }
    }, [visible])
    return <Modal {...props} />
}
