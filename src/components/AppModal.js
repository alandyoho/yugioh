import React, { useCallback, useEffect, useRef, useState } from "react"
import { Modal } from "react-native"
import AlertLayer, { alertStack } from "./AlertLayer"

// Use this in place of React Native's <Modal>. A Modal is a window of its own on the phone, so nothing
// the app draws can appear above it. This one draws the app's questions and menus itself while it's
// the window on top. It counts from when it's really on screen: iOS can fail to open one.
export default function AppModal({ children, onShow, ...props }) {
    const visible = props.visible !== false
    const [window] = useState(() => ({}))
    const close = useRef(null)
    const shown = useCallback((event) => {
        if (!close.current) close.current = alertStack.opened(window)
        if (onShow) onShow(event)
    }, [onShow])
    useEffect(() => {
        if (!visible) return undefined
        return () => { if (close.current) close.current(); close.current = null }
    }, [visible])
    return (
        <Modal {...props} onShow={shown}>
            {children}
            <AlertLayer window={window} />
        </Modal>
    )
}
