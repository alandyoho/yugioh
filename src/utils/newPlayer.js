// Whether Juno should greet this player (WelcomePage.js): someone who hasn't met them and hasn't done
// anything in the app yet. Accounts from before the greeting have no `greeted`, so those who already
// have a Deck, a friend, a duel or a finished lesson are left alone.
export function isNewPlayer(profile, lessonsDone = []) {
    if (!profile || !profile.username || profile.greeted) return false;
    const none = (list) => !Array.isArray(list) || !list.length;
    return none(profile.decks) && none(profile.friends) && !profile.hostedBy && none(lessonsDone);
}
