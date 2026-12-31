// Who may change which documents through /db (server.js). Reading is open to signed-in
// players (other players' email addresses are hidden separately); writing is limited to:
//
//   users/<name>   your own profile, which keeps your email, its own username and its shown name. Someone
//                  else's only to: send a friend request (add yourself to friendRequests),
//                  accept one of theirs (add yourself to friends, after they asked you), or
//                  invite them to a duel (add yourself to duelInvites, while your room invites
//                  them). A new profile only with your own email, one per account.
//   decks/<name>-<deck>  your own decks.
//   rooms/<host>, rooms/<host>~2 …  (rooms.js)  the two players in it. Anyone else may only join an open room (set
//                  opponent to themselves; a room for an invited friend only for that friend
//                  or the practice bot), or, if invited, decline. Only the host opens or
//                  closes a room; nobody changes its host, or puts a third player in it, or
//                  opens a new room over a duel that's still going.
//   cards/<id>     card data shared by everyone: added once, never changed or removed.
//
// "You" are every profile whose email is your account's email (normally exactly one).
import { nameTaken } from './playerNames.js';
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
      if (method === 'DELETE') return null;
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
        const myProfile = profiles.find((p) => p.id === name).data;
        const asked = [...(myProfile.friendRequests || []), ...(myProfile.friends || [])];
        if (asked.includes(id)) return null;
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
