# yugioh


This here is a fully functional, mobile friendly yugioh simulator. You can do a whole lotta fun stuff, like create decks using any card you want, search for and add friends also using the app, and...of course...DUEL. If releasing this bad boy to the public were legal, I would have done so already. If you're a programmer and a yugioh fan, please feel free to fork this bad boy, and try it out. 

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

