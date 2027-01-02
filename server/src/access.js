// Who may change which documents through /db (server.js). Reading is open to signed-in
// players (other players' email addresses are hidden separately); writing is limited to:
//
//   users/<name>   your own profile, which keeps your email, its own username and its shown name. Someone
//                  else's only to: send a friend request (add yourself to friendRequests),
//                  accept one of theirs (add yourself to friends, after they asked you), or
//                  invite them to a duel (add yourself to duelInvites, while your room invites
//                  them). A new profile only with your own email, one per account, under a name
//                  that fits the rules (playerNames.js) and with no friends yet. Your own lists
//                  of friends and of requests only grow by what the other player did first
//                  (ownFriendLists). Leaving (DELETE) takes your decks and rooms with you, and
//                  your name out of other players' lists (forgetPlayer): not mid-duel.
//   decks/<name>-<deck>  your own decks. Reading them is yours alone too (canReadDeck): friends
//                  see each other's through /friends/<name>/decks.
//   rooms/<host>, rooms/<host>~2 …  (rooms.js)  the two players in it. Anyone else may only join an open room (set
//                  opponent to themselves; a room for an invited friend only for that friend
//                  or the practice bot), or, if invited, decline. Only the host opens or
//                  closes a room; nobody changes its host, or puts a third player in it, or
//                  opens a new room over a duel that's still going.
//   cards/<id>     card data shared by everyone: added once, never changed or removed.
//
// "You" are every profile whose email is your account's email (normally exactly one).
import { nameProblem, nameTaken } from './playerNames.js';
import { MAX_DUELS_AT_ONCE, roomOwner, unfinished } from './rooms.js';

export class AccessError extends Error {
  constructor(message) {
    super(message);
    this.status = 403;
    this.code = 'permission-denied';
  }
}

const deny = (message) => { throw new AccessError(message); };
const sameEmail = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const isArrayOp = (value, op, values) => value && typeof value === 'object' && value.__op === op
  && Array.isArray(value.values) && value.values.length === values.length && value.values.every((v, i) => v === values[i]);

// A PATCH that changes exactly one field, by adding exactly one value to it.
const onlyAdds = (fields, field, value) => fields && typeof fields === 'object'
  && Object.keys(fields).length === 1 && isArrayOp(fields[field], 'arrayUnion', [value]);

// The username a deck id belongs to: the longest existing username it starts with, followed
// by "-" (usernames may themselves contain "-").
export function deckOwner(deckId, usernames) {
  let owner = null;
  for (const name of usernames) {
    if (deckId.startsWith(`${name}-`) && (!owner || name.length > owner.length)) owner = name;
  }
  return owner;
}

// Whether this account may read a deck: only its owner. (Profiles: [{ id, data }].)
export function canReadDeck(me, profiles, deckId) {
  const owner = deckOwner(deckId, profiles.map((p) => p.id));
  const profile = owner && profiles.find((p) => p.id === owner);
  return !!(me && profile && profile.data && sameEmail(profile.data.email, me.email));
}

const list = (v) => (Array.isArray(v) ? v.filter((name) => typeof name === 'string') : []);
// Your own profile as it may be saved: your lists of friends and of requests without the names you
// added yourself. A request is only ever added by the player asking, and a friend by the player
// saying yes (both on your profile, below), or by you to someone who asked. Otherwise saving "they
// asked me" and then "yes" would make anyone your friend, with what friends may see of each other.
// A list that isn't a list of names stays as it was. (Left out, not refused: an app saving a
// profile it read a moment ago must not fail.)
export function ownFriendLists(id, previous, next) {
  if (!next || typeof next !== 'object') return next;
  const out = { ...next };
  // A new profile starts with neither.
  const asked = new Set(list(previous && previous.friendRequests)), friendsBefore = new Set(list(previous && previous.friends));
  if (next.friendRequests !== undefined) out.friendRequests = list(next.friendRequests).filter((name) => asked.has(name));
  if (next.friends !== undefined) out.friends = list(next.friends).filter((name) => friendsBefore.has(name) || (name !== id && asked.has(name)));
  return out;
}

// A name that an older one with "-" in it starts with ("kaiba" and "kaiba-bot"): its decks would
// be read as the newcomer's. Capitals don't make a different name.
export const nameShadows = (profiles, id) => profiles.some((p) => p.id.toLowerCase().startsWith(`${String(id).toLowerCase()}-`));

// What a player leaving takes with them: their decks, the decks sent to or by them, their rooms,
// and their name in other players' lists. (Their duels stay in the other players' history, so the
// name itself is kept for them: server.js, FORMER.)
// Returns the users changed. Call it inside a transaction, before the profile itself goes.
export function forgetPlayer(db, id, { gifts = 'deckGifts' } = {}) {
  const profiles = db.listDocuments('users');
  const names = profiles.map((p) => p.id);
  const theirs = db.listDocuments('rooms').filter((room) => roomOwner(room.id, (name) => names.includes(name)) === id || (room.data && room.data.host === id));
  // Every room of theirs, however it was opened: not with a duel going in it.
  if (theirs.some((room) => unfinished(room.data))) deny('Finish or leave your duels first');
  const rooms = theirs.map((room) => room.id);
  for (const deck of db.listDocuments('decks')) if (deckOwner(deck.id, names) === id) db.deleteDocument('decks', deck.id);
  for (const gift of db.listDocuments(gifts)) if (gift.data && (gift.data.to === id || gift.data.from === id)) db.deleteDocument(gifts, gift.id);
  for (const room of rooms) db.deleteDocument('rooms', room);
  const changed = [];
  for (const { id: other, data } of profiles) {
    if (other === id || !data) continue;
    const fields = ['friends', 'friendRequests'].filter((f) => Array.isArray(data[f]) && data[f].includes(id));
    if (!fields.length) continue;
    db.putDocument('users', other, { ...data, ...Object.fromEntries(fields.map((f) => [f, data[f].filter((name) => name !== id)])) });
    changed.push(other);
  }
  return { users: changed, rooms };
}

// Throws AccessError unless the write is allowed. Returns 'skip' when it should answer as if
// done without writing (adding a card that's already stored).
//   me        the signed-in account { email }
//   profiles  every profile: [{ id, data }]
//   method    PUT | PATCH | DELETE;  body: { data, merge } for PUT, { fields } for PATCH
//   previous  the document now (null if missing);  next: what the write would make it
//   botName   the practice bot's username, if there is one
//   roomOf    (room id) => that room, or null
//   duelsGoing  (username) => how many unfinished duels they have
export function checkWrite({ me, profiles, collection, id, method, body, previous, next, botName = null, roomOf = () => null, duelsGoing = () => 0 }) {
  const mine = new Set(profiles.filter((p) => p.data && sameEmail(p.data.email, me.email)).map((p) => p.id));

  if (collection === 'cards') {
    if (method === 'DELETE') deny("Cards can't be removed");
    if (previous) return 'skip';
    return null;
  }

  if (collection === 'decks') {
    const owner = deckOwner(id, profiles.map((p) => p.id));
    if (!owner || !mine.has(owner)) deny('That deck belongs to another player');
    return null;
  }

  if (collection === 'users') {
    if (mine.has(id)) {
      if (method === 'DELETE') {
        if (duelsGoing(id) > 0) deny('Finish or leave your duels first');
        return null;
      }
      if (!next || !sameEmail(next.email, me.email)) deny("Your profile's email is changed from Settings");
      if (next.username !== undefined && next.username !== id) deny("Your username can't be changed");
      // Only one that was earned: POST /badges/show. (Older apps save profiles without it.)
      if (next.badge !== undefined && next.badge !== ((previous && previous.badge) ?? null) && next.badge !== (previous && previous.badge)) deny('Choose your badge from your page');
      if (next.shownName !== undefined && next.shownName !== (previous && previous.shownName)) deny('Your name is changed from your profile');
      return null;
    }
    if (!previous) {
      if (method !== 'PUT') deny('No such player');
      if (!next || !sameEmail(next.email, me.email)) deny('A new profile needs your own email');
      if (next.username !== undefined && next.username !== id) deny("A profile's username must match its name");
      if (mine.size) deny('You already have a profile');
      if (nameTaken(profiles, id) || next.shownName !== undefined) deny('That username is taken');
      // A name's shape (the practice bot's is older than the rules). Without "-" in it, and not the
      // start of an older name that has one, it can't be read as the owner of someone else's deck
      // ("ann-Blue" and ann's deck "Blue-Eyes").
      const problem = id === botName ? null : nameProblem(id);
      if (problem) deny(`That username can't be used. ${problem}`);
      if (nameShadows(profiles, id)) deny('That username is taken');
      if (next.badge !== undefined && next.badge !== null) deny('Choose your badge from your page');
      return null;
    }
    // Someone else's profile: only the three friendly nudges, each adding your own name.
    if (method !== 'PATCH') deny("That's another player's profile");
    const fields = body && body.fields;
    // A duel invite names the room, which has to be yours and inviting them.
    const asked = fields && fields.duelInvites && Array.isArray(fields.duelInvites.values) ? fields.duelInvites.values[0] : null;
    if (typeof asked === 'string' && onlyAdds(fields, 'duelInvites', asked)) {
      const room = roomOf(asked);
      if (room && mine.has(room.host || asked) && room.invited === id && !room.opponent) return null;
      deny("Your room isn't inviting that player");
    }
    for (const name of mine) {
      if (onlyAdds(fields, 'friendRequests', name)) return null;
      if (onlyAdds(fields, 'friends', name)) {
        // Saying yes: they asked you (their name is among your requests). Your own list of
        // friends proves nothing: someone who took you off theirs would be put back by it.
        // (Said again after it's done, because the answer got lost: they list you already.)
        const myProfile = profiles.find((p) => p.id === name).data;
        if (list(myProfile.friendRequests).includes(id) || list(previous.friends).includes(name)) return null;
        deny("They haven't asked to be your friend");
      }
    }
    deny("That's another player's profile");
  }

  if (collection === 'rooms') {
    const names = new Set(profiles.map((p) => p.id));
    const host = (previous && previous.host) || roomOwner(id, (name) => names.has(name));
    const isHost = mine.has(host);
    const opponentIsMe = !!(previous && previous.opponent && mine.has(previous.opponent));
    if (method === 'DELETE') {
      if (!isHost) deny('Only the host can close a room');
      return null;
    }
    if (!previous) {
      // Leaving after the host already closed the room is fine: nothing to do.
      if (!isHost) return 'skip';
      if (next && next.host !== undefined && next.host !== host) deny("A room's host is the player who opened it");
      return null;
    }
    const hostBefore = previous.host === undefined ? host : previous.host;
    if (next && next.host !== undefined && next.host !== hostBefore) deny("A room's host can't be changed");
    // Older versions of the app open every room under your name: not over a duel still going.
    if (isHost && method === 'PUT' && !(body && body.merge) && unfinished(previous) && previous.duel && next && !next.opponent) deny('You have a duel going in that room');
    if (isHost || opponentIsMe) {
      const opponentNow = next ? next.opponent : undefined;
      if (opponentNow && opponentNow !== previous.opponent) deny('Only a player can join a room');
      return null;
    }
    // Not in the room: join it, or turn down its invite.
    const fields = method === 'PATCH' ? body && body.fields : null;
    const keys = fields && typeof fields === 'object' ? Object.keys(fields) : [];
    if (keys.length === 1 && keys[0] === 'opponent' && mine.has(fields.opponent)) {
      const joiner = fields.opponent;
      if (previous.opponent) deny('That room already has an opponent');
      if (previous.invited && previous.invited !== joiner && joiner !== botName) deny('That room is for an invited friend');
      if (previous.invited === joiner && previous.inviteDeclined) deny('You declined that invite');
      if (joiner !== botName && duelsGoing(joiner) >= MAX_DUELS_AT_ONCE) deny(`You have ${MAX_DUELS_AT_ONCE} unfinished duels. Finish or leave one first.`);
      return null;
    }
    if (keys.length === 1 && keys[0] === 'inviteDeclined' && fields.inviteDeclined === true && mine.has(previous.invited)) return null;
    deny("You're not in that duel");
  }

  deny('Not allowed');
  return null;
}
