import { Alert, Platform } from 'react-native';

// React Native for web ships Alert.alert as a function that does nothing, so login errors,
// sign-up errors and the dueling room's card menus never appeared in the browser.
// This shows them with the browser's own dialogs instead.
function webAlert(title, message, buttons, options = {}) {
  const text = [title, message].filter(Boolean).join('\n\n');
  const list = buttons && buttons.length ? buttons : [{ text: 'OK' }];
  const press = (button) => button && button.onPress && button.onPress();
  const dismiss = () => {
    const cancel = list.find((b) => b.style === 'cancel');
    if (cancel) press(cancel);
    else if (options.onDismiss) options.onDismiss();
  };

  if (list.length === 1) {
    window.alert(text);
    press(list[0]);
    return;
  }
  if (list.length === 2) {
    // OK picks the button that isn't "cancel" (or the second one); Cancel picks the other.
    const cancelIndex = list.findIndex((b) => b.style === 'cancel');
    const okButton = list[cancelIndex === 0 ? 1 : cancelIndex === 1 ? 0 : 1];
    const okLabel = okButton.text || 'OK';
    if (window.confirm(`${text}\n\nOK = ${okLabel}`)) press(okButton);
    else press(list[list.indexOf(okButton) === 0 ? 1 : 0]);
    return;
  }
  const choices = list.map((b, i) => `${i + 1}. ${b.text}`).join('\n');
  const answer = window.prompt(`${text ? `${text}\n\n` : ''}${choices}\n\nType a number:`);
  const picked = list[Number(answer) - 1];
  if (picked) press(picked);
  else dismiss();
}

if (Platform.OS === 'web' && typeof window !== 'undefined') {
  Alert.alert = webAlert;
}
