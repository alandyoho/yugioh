import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Whether the phone's Reduce Motion setting is on; null until the phone has answered. */
export default function useReduceMotion() {
    const [reduce, setReduce] = useState(null);
    useEffect(() => {
        let live = true;
        AccessibilityInfo.isReduceMotionEnabled().then((on) => live && setReduce(on), () => live && setReduce(false));
        const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
        return () => { live = false; sub.remove(); };
    }, []);
    return reduce;
}
