# yugioh


This here is a fully functional, mobile friendly yugioh simulator. You can do a whole lotta fun stuff, like create decks using any card you want, search for and add friends also using the app, and...of course...DUEL. If releasing this bad boy to the public were legal, I would have done so already. If you're a programmer and a yugioh fan, please feel free to fork this bad boy, and try it out. 

## Rules

Duels follow **Master Rule 2** (the rules from 2011 until Pendulum cards arrived in 2014):

- The board has no Extra Monster Zones: Fusion, Synchro and Xyz Monsters go to the Monster Zones.
- Only one Field Spell can be face-up on the whole field. When a player puts one face-up, a
  face-up Field Spell on the other side goes to its owner's graveyard (the server does this).
- The deck builder only offers cards released in English before 2014-07-10, so no Pendulum
  or Link Monsters.

The app doesn't enforce the other rules: players move their own cards, as at a table.

## Running it

Everything runs on your own computer; there's no cloud backend anymore. You need Node 24 or newer.

1. Start the server (accounts, decks, duels and live updates). See [server/README.md](server/README.md).

   ```bash
   cd server && npm install && npm start
   ```

2. In another terminal, start the app:

   ```bash
   npm install
   npx expo start
   ```

   Open it in Expo Go on a phone on the same Wi-Fi, or press `w` for the web version.

Card search and card images come from the public [YGOPRODeck API](https://ygoprodeck.com/api-guide/).
## Tests

`npm test` in `server/`. Some tests need the card library (`node scripts/fetch-card-library.js`, not in
the repo) and are skipped without it. Three of them guard against changing cards by accident:

- **`card-steps`**: what the app reads from every card, saved in `test/fixtures/card-steps.jsonl`. When
  a change to a reader is meant, `node scripts/card-steps.js --update` lists the cards it changed and
  saves the new readings to commit with it.
- **`step-shapes`**: every effect step uses settings and values listed in `shared/step-shapes.js`.
- **`duel-scenes`**: recorded duels, replayed against the server's rules.
  `node scripts/record-duels.js --update` saves how they come out after a rule change; the same script
  records new ones.

## Running on pi-homelab

Both servers run on the Raspberry Pi `pi-homelab` as user services that start at boot:

| Service | Port | Folder on the Pi |
|---|---|---|
| `yugioh-server` (game server) | 4000 | `~/yugioh-server` |
| `yugioh-app` (Expo app server) | 8082 (8081 is Homebridge) | `~/yugioh-app` |

Open the app at `http://100.94.219.48:8082` in a browser, or `exp://100.94.219.48:8082` in
Expo Go, from any device on the tailnet. See `server/README.md` for the game server.

The code is edited on the Mac and copied to the Pi; the app server reloads on its own:

```bash
rsync -a --delete --exclude /node_modules --exclude /.git --exclude /server --exclude /.expo --exclude /web-build --exclude /dist --exclude .DS_Store ./ yoho@pi-homelab:yugioh-app/
```

After changing `package.json`, also run
`ssh yoho@pi-homelab 'cd ~/yugioh-app && PATH=$HOME/.local/opt/node/bin:$PATH npm ci && systemctl --user restart yugioh-app'`.

Expo Go only opens the project when the app server is signed in to the same Expo account as
Expo Go. Sign in once on the Pi (it asks for your Expo password):

```bash
ssh yoho@pi-homelab
cd ~/yugioh-app && PATH=$HOME/.local/opt/node/bin:$PATH npx expo login
systemctl --user restart yugioh-app
```

