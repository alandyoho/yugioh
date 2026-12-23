import { Dimensions } from "react-native"

// Sizes that depend on the screen, worked out each time they're used.
//
// A size worked out once, when the code first loads, keeps whatever the screen
// reported at that moment. Expo Go can load the code while the app isn't fully on
// screen (reloading after an update while the phone is locked or in the app
// switcher), and then the field's zones came out a few points tall and stayed
// that way. Reading the window each time gives the real size on the next draw.
export const windowSize = () => Dimensions.get("window")

// One field zone: the board is 7 zones across and 12 rows of screen height.
export const zoneStyle = () => {
    const { width, height } = windowSize()
    return { height: height / 12, width: width / 7.1, borderColor: "black", borderRadius: 10, borderWidth: 1 }
}

// Room kept under your board for your hand: your Spell & Trap row sits right above it.
export const HAND_SPACE = 150

// Where the two boards end, worked out the same way the screen lays them out: the
// opponent's board fills the top 12/32 of the screen, and your three rows sit on
// top of the hand space at the bottom. The band between them holds the phase panel
// and the Life Points.
export const boardLayout = () => {
    const { height } = windowSize()
    const zone = height / 12
    const opponentBottom = height * 12 / 32
    const myTop = height - HAND_SPACE - 3 * zone
    return { zone, opponentBottom, myTop, bandCenter: (opponentBottom + myTop) / 2 }
}
