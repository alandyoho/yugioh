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

## Where it runs now: pi-homelab

The live server runs on the Raspberry Pi `pi-homelab`, not on the Mac. The Pi is wired and on
Tailscale, so phones on the tailnet reach it at `http://100.94.219.48:4000`.

- Code and data: `~/yugioh-server` on the Pi (data in `~/yugioh-server/data`). That copy is the
  real one; `server/data` on the Mac is an old copy from before the move. Don't start the server
  on the Mac too, or the two copies will drift apart.
- Node 24 is installed in `~/.local/opt/node` on the Pi (not system-wide).
- It runs as a user service that starts at boot and restarts on failure:
  ```bash
  ssh yoho@pi-homelab systemctl --user status yugioh-server
  ssh yoho@pi-homelab journalctl --user -u yugioh-server -n 50
  ssh yoho@pi-homelab systemctl --user restart yugioh-server
  ```
- To deploy server code changes from the Mac:
  ```bash
  rsync -a --delete --exclude node_modules --exclude data server/ yoho@pi-homelab:yugioh-server/
  ssh yoho@pi-homelab 'cd ~/yugioh-server && PATH=$HOME/.local/opt/node/bin:$PATH npm ci --omit=dev && systemctl --user restart yugioh-server'
  ```
- Password resets run on the Pi: `ssh yoho@pi-homelab 'cd ~/yugioh-server && ~/.local/opt/node/bin/node src/reset-password.js <email>'`
- The app finds it through `EXPO_PUBLIC_API_URL=http://100.94.219.48:4000` in the app's `.env`.
- Saved picture links include the server's address. When the server moved, links pointing at the
  Mac were rewritten to the Pi's address; a future move needs the same rewrite.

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

Testing created two accounts, `testduelist` (`duelist@example.test`) and `guestduelist` (`guest@example.test`). They exist only in this computer's `server/data`, and their passwords are in `server/data/TEST_ACCOUNTS.md`, which git ignores. To give one a new password, run `npm run reset-password -- <email>`.

To start over without them, stop the server and delete `server/data`.
