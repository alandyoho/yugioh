# yugioh local server

Replaces Firebase. It runs on your own computer and stores everything there:

- **Accounts:** sign-up, login and logout. Passwords are stored as scrypt hashes, never as plain text.
- **Data:** users, decks, rooms and cards, in a SQLite file.
- **Files:** profile pictures, plus copies of card images.
- **Live updates:** over WebSocket, so both players in a duel see each other's moves.
- **Small answers:** large answers are compressed (`src/compress.js`), a change is answered without the
  document, and cards are dealt into a duel without their set lists and prices.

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

## Backups

A Mac fetches a copy of the live server's data every night into `~/Backups/yugioh`, over the same
SSH key used to deploy. Nothing is installed on the Pi. The job looks every hour, and when the Mac
wakes, and makes one copy a day (the day turns at 4 AM). A copy is a folder named after its time,
with the database, the uploaded pictures and a `manifest.json` that has a checksum for each. It
keeps the last 14 days, the first of each week for 8 weeks and the first of each month for 12 months.

```bash
YUGIOH_SERVER=yoho@<the Pi's address> node scripts/backup.js install   # every night from now on
YUGIOH_SERVER=yoho@<the Pi's address> node scripts/backup.js run       # a copy now
node scripts/backup.js list                                            # the copies, and any problem
node scripts/backup.js uninstall                                       # stop; the copies stay
```

Run `install` again after changing `scripts/backup.js`: the job runs its own copy of it. The log is
`~/Library/Application Support/yugioh-backup/backup.log`.

The Mac shows a notification, at most once a day for each of these, when:

- there has been no copy for two days, and why;
- some pictures couldn't be fetched (the rest was saved);
- a copy has less than half the accounts, players, decks or pictures of the last one that was right.
  Nothing is removed while that lasts. If the small one is right, say so with
  `node scripts/backup.js accept`;
- an old copy couldn't be removed.

It can't tell you if the job itself no longer starts, so look at `list` now and then.

To put a copy back:

1. `node scripts/backup.js restore latest ~/yugioh-restored` (or a copy's name from `list`). It
   checks the copy first, and only writes into a new or empty folder.
2. Look at it: `DATA_DIR=~/yugioh-restored PORT=4100 HOST=127.0.0.1 node src/index.js`, then stop
   it. Anything done there is in that folder, so restore again into a new one for the next step.
3. Stop the server on the Pi. Move `data/yugioh.sqlite`, `data/yugioh.sqlite-wal`,
   `data/yugioh.sqlite-shm` and `data/uploads` aside together: the old `-wal` and `-shm` beside the
   new database would damage it. Copy the restored ones in, and start the server.

A copy has everyone's emails, password hashes and sign-ins in it, so keep the folder private. It
leaves out what can be made again (the card library, app updates, logs) and the keys beside the
database (`apns.json`, `AuthKey_*.p8`, `mail.json`, `bot-account.json`). On a new machine those have
to be put back by hand before notifications, emails and the practice bot work.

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

## Practice decks and the duel bot

`scripts/` has two tools that talk to the running server over its normal API (run them on
the Pi from `~/yugioh-server`, with Node 24 on the PATH):

- **`node scripts/import-structure-decks.js [player] [--force]`** builds the practice decks
  from `scripts/structure-decks.json`, the 2009 starter decks (the game follows Master Rule 2,
  and all their cards came out before 2014-07-10): "Yugi Reloaded Starter Deck" (46 cards),
  "Dawn of the Xyz Starter Deck" (40 + 3 Xyz) and "5D's 2009 Starter Deck" (40 + 3 Synchro) in
  `player`'s account (default `yugi`), and "Kaiba Reloaded Starter Deck" (48 cards) in the
  bot's account. Card data comes from YGOPRODeck; pictures are copied to this server.
- **`node scripts/duel-bot.js [host] [--turns=N]`** is a practice opponent, `kaiba-bot`.
  It waits for `host` to open a duel room, joins with the Kaiba deck, and plays its turns
  when the duel (kept by the server in `room.duel`) says it's the bot's turn, going through
  the phases and ending its turn. It stops when the duel is over, after `--turns` of its own
  turns if given, or when the host leaves the room. The app's "Play against the bot" button
  asks the server to start it (`POST /bot/invite`), so it rarely needs starting by hand.

The first run creates the bot's account; its password is kept in `data/bot-account.json`.
To run the bot in the background on the Pi, with its log in `data/bot.log`:

```bash
systemd-run --user --unit=yugioh-bot --working-directory=$HOME/yugioh-server --collect \
  -p StandardOutput=append:$HOME/yugioh-server/data/bot.log -p StandardError=append:$HOME/yugioh-server/data/bot.log \
  $HOME/.local/opt/node/bin/node scripts/duel-bot.js yugi
```

Stop it early with `systemctl --user stop yugioh-bot` (it leaves the room first).

The scripts call the server at `http://100.94.219.48:4000` (set `API_URL` to change it).
Don't use `localhost`: the server builds picture links from the address it's called on.

## Card library (slow download from YGOPRODeck)

`scripts/fetch-card-library.js` downloads, over about a week, everything needed to stop asking
YGOPRODeck for cards: the details of all ~6,160 cards in the game's card pool (English cards
released before 2014-07-10), each card's small and full-size pictures (~12,600 files, about
1.1 GB), and the card set and archetype lists. It goes to `data/card-library/`.
The server hands out these pictures itself (`src/ownPictures.js`): it serves them as `/files/<id>.jpg`
and `/files/<id>_small.jpg`, and points YGOPRODeck picture links in its answers at them.

YGOPRODeck blocks clients that make more than 20 API requests a second, and blacklists ones that
pull many images quickly, so the script is deliberately slow: one request at a time, a random
gap of at least 20 seconds (about 45 seconds on average), a few random breaks of 20 minutes to
2 hours, and waits of hours after any failure. After 6 failures in a row it stops for good and
says so in its log. It saves progress after every request and resumes where it left off.

On the Pi it runs as the user service `yugioh-card-library`, which starts again after a reboot
and stays stopped once the download is done:

```bash
cd ~/yugioh-server && PATH=$HOME/.local/opt/node/bin:$PATH node scripts/fetch-card-library.js --status
cd ~/yugioh-server && PATH=$HOME/.local/opt/node/bin:$PATH node scripts/fetch-card-library.js --verify   # COMPLETE, or what's missing
tail -5 ~/yugioh-server/data/card-library.log
systemctl --user stop yugioh-card-library      # pause; start it again to resume
```

The app still uses YGOPRODeck directly until this finishes and is switched over.

## Card rules coverage report

`scripts/coverage-report.js` sorts every card in the card library by what the app's rules code
does with it: applied (the app carries out the whole effect), partly applied, skipped (its text
changes ATK/DEF in a way the app doesn't apply yet, with the reason), manual (you play it by
hand, with what kind of effect it is) or no effect. It also marks the cards in saved decks. It
writes `data/coverage/coverage.json` and a page to browse it, `data/coverage/index.html`.
Run it again after changing `shared/stats.js` or `shared/attack-responses.js`:

```bash
cd ~/yugioh-server && PATH=$HOME/.local/opt/node/bin:$PATH node scripts/coverage-report.js
```

The page loads `coverage.json` with fetch, so open it through a web server, not as a file.
