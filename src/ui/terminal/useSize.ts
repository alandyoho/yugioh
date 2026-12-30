import { useCallback, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

export type Size = { width: number; height: number };

// The view's measured size, which the vector border is drawn to. Null until the first layout.
export function useSize(): [Size | null, (event: LayoutChangeEvent) => void] {
  const [size, setSize] = useState<Size | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((was) => (was && was.width === width && was.height === height ? was : { width, height }));
  }, []);
  return [size, onLayout];
}
