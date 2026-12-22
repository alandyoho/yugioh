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
