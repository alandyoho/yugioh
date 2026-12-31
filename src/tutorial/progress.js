// Which lessons a player has finished, kept on this phone.
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (username) => `tutorial-done:${username || ''}`;

export async function readDone(username) {
  try {
    const done = JSON.parse((await AsyncStorage.getItem(key(username))) || '[]');
    return Array.isArray(done) ? done.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export const saveDone = (username, done) => AsyncStorage.setItem(key(username), JSON.stringify(done));
