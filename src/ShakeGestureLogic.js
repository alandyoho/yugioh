import { Accelerometer } from 'expo-sensors';

const THRESHOLD = 100;

// Calls `handler` when the phone is shaken (used to draw a card in the dueling room).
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
        let lastX, lastY, lastZ;
        let lastUpdate = 0;
        const onReading = ({ x, y, z }) => {
            const now = Date.now();
            if (now - lastUpdate <= 100) return;
            const elapsed = now - lastUpdate;
            lastUpdate = now;
            if (lastX !== undefined) {
                const speed = Math.abs(x + y + z - lastX - lastY - lastZ) / elapsed * 10000;
                if (speed > THRESHOLD) handler();
            }
            lastX = x;
            lastY = y;
            lastZ = z;
        };
        try {
            ShakeEventExpo.subscription = Accelerometer.addListener(onReading);
        } catch {
            // Some browsers report a sensor but can't deliver readings.
        }
    }

    static removeListener() {
        ShakeEventExpo.subscription?.remove();
        ShakeEventExpo.subscription = null;
    }
}
