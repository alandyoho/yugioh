# yugioh local server

Replaces Firebase. It runs on your own computer and stores everything there:

- **Accounts:** sign-up, login and logout. Passwords are stored as scrypt hashes, never as plain text.
- **Data:** users, decks, rooms and cards, in a SQLite file.
- **Files:** profile pictures, plus copies of card images.
- **Live updates:** over WebSocket, so both players in a duel see each other's moves.

The only outside service the app still uses is [YGOPRODeck](https://ygoprodeck.com/api-guide/), for card search and card images. When a card is added to a deck, the server keeps its own copy of the image.

Needs Node 24 or newer (for the built-in `node:sqlite`).

## Run it

```bash
cd server
npm install
npm start
```

It listens on port 4000 and prints its addresses on your network. The app finds it automatically:

- **Web build:** uses the same host as the page, on port 4000.
- **Expo Go or a dev build on a phone:** uses the host the app was loaded from, which is your computer. The phone has to be on the same Wi-Fi.

To point the app somewhere else, set `EXPO_PUBLIC_API_URL` in the app's `.env` (see `.env.example`).

Settings (environment variables):

| Variable   | Default        | What it does                                                    |
|------------|----------------|-----------------------------------------------------------------|
| `PORT`     | `4000`         |                                                                 |
| `HOST`     | `0.0.0.0`      | Listen on every network interface, so phones can connect        |
| `DATA_DIR` | `server/data`  | Where the database (`yugioh.sqlite`) and `uploads/` are kept    |

**Back up** by copying `server/data` while the server is stopped. It is git-ignored.

## Forgotten passwords

There's no email service, so the person running the server resets the password:

```bash
npm run reset-password -- player@example.com
```

This prints a temporary password and signs that player out everywhere. They can change it from their profile. It works while the server is running.

## Tests

```bash
npm test
```

## Security

This is meant for a home network. Every signed-in player can read and write every document, as the old Firebase rules allowed (`allow read, write;`), except that signed-out visitors can only check whether a username is taken. Traffic is plain HTTP, so don't expose port 4000 to the internet.

## Local test accounts

These were created while testing and exist only in this computer's `server/data`. They're test values, not real accounts:

| Username       | Email                  | Password     |
|----------------|------------------------|--------------|
| `testduelist`  | `duelist@example.test` | `Duel-Test-2026`     |
| `guestduelist` | `guest@example.test`   | `RL1J4R-Zcwgm`    |

To start over without them, stop the server and delete `server/data`.
