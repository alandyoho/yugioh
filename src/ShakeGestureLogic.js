import { Accelerometer } from 'expo-sensors';
import { READING_EVERY, shakeDetector } from './utils/shakeDetector';

// Calls `handler` when the phone is shaken (used to take back the last move in the dueling room).
// Does nothing where there is no accelerometer, such as a web browser or a simulator.
export default class ShakeEventExpo {
    static subscription = null;

    static async addListener(handler) {
        ShakeEventExpo.removeListener();
        try {
            if (!(await Accelerometer.isAvailableAsync())) return;
        } catch {
            return;
        }
        const isShake = shakeDetector();
        try {
            Accelerometer.setUpdateInterval(READING_EVERY);
            ShakeEventExpo.subscription = Accelerometer.addListener((reading) => {
                if (isShake(reading, Date.now())) handler();
            });
        } catch {
            // Some browsers report a sensor but can't deliver readings.
        }
    }

    static removeListener() {
        ShakeEventExpo.subscription?.remove();
        ShakeEventExpo.subscription = null;
    }
}
