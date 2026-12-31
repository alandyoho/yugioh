// What a username may look like: the same rules the server has for changing your name
// (nameProblem in server/src/playerNames.js; server/test/username-rules.test.js keeps them equal).
export const NAME_MIN = 3, NAME_MAX = 16;

// The problem in words, or null. typing: don't complain yet that it's too short.
export function usernameProblem(name, { typing = false } = {}) {
  if (typing && name.length < NAME_MIN && /^[A-Za-z][A-Za-z0-9_]*$/.test(name)) return null;
  if (name.length < NAME_MIN || name.length > NAME_MAX) return `Use ${NAME_MIN} to ${NAME_MAX} characters.`;
  if (!/^[A-Za-z0-9_]+$/.test(name)) return 'Use only letters, numbers and _.';
  if (!/^[A-Za-z]/.test(name)) return 'Start with a letter.';
  return null;
}
