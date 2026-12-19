// Sets style props directly on a view without a re-render (used for drag-and-drop highlights).
// Native views still support setNativeProps; react-native-web dropped it, so on web the
// matching CSS is written straight to the DOM node instead.
const PIXEL_PROPS = new Set(['top', 'right', 'bottom', 'left', 'width', 'height']);

export default function setNativeProps(ref, props) {
  if (!ref) return;
  if (typeof ref.setNativeProps === 'function') {
    ref.setNativeProps(props);
    return;
  }
  const node = ref.style ? ref : (typeof ref.getNativeRef === 'function' ? ref.getNativeRef() : null);
  if (!node || !node.style) return;
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined) {
      node.style[key] = '';
    } else if (typeof value === 'number' && PIXEL_PROPS.has(key)) {
      node.style[key] = `${value}px`;
    } else {
      node.style[key] = String(value);
    }
  }
}
