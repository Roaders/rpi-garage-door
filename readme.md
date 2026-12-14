# RPI Garage Door

A Raspberry Pi wired to the garage door's opener button, two reed switches that sense whether the door is open or closed, and optionally a camera. The server drives the Pi's pins and serves a small API; everything that opens the door or shows its state is a client of that API.

## How it fits together

```
                          ┌───────────────────────────────────────┐
                          │ Raspberry Pi                          │
   relay ──── opener ◀────┤  garage door server (garage-door      │
   reed switches ────────▶│  start): GPIO, camera, users, API     │
   camera ───────────────▶│                                       │
                          └───────▲────────────▲───────────▲──────┘
                      HTTP(S) +   │            │           │   HTTP(S) + socket.io
                      socket.io   │            │           │
                ┌─────────────────┴──┐ ┌───────┴────────┐ ┌┴──────────────────────┐
                │ Web UI             │ │ Home Assistant │ │ Node-RED nodes        │
                │ (served by the     │ │ bridge         │ │ (node-red-contrib-    │
                │ server, in your    │ │ (garage-door   │ │ rpi-garage-door)      │
                │ browser)           │ │ home-assist.)  │ │                       │
                └────────────────────┘ └───────┬────────┘ └───────────────────────┘
                                               │ MQTT
                                       ┌───────┴────────┐
                                       │ MQTT broker    │
                                       │ (Mosquitto)    │
                                       └───────┬────────┘
                                               │ MQTT
                                       ┌───────┴────────┐
                                       │ Home Assistant │
                                       └────────────────┘
```

Every client logs in with a user created by `garage-door create-user`, gets the door's state pushed to it over socket.io, and opens or closes the door through the server's HTTP API.

| Client | What you get | Runs on | Set up |
|---|---|---|---|
| Web UI | Open and close buttons, live door state and camera pictures | Your browser; the server serves it | Nothing extra: open the server's address |
| Home Assistant | A "Garage Door" cover entity for dashboards, automations and voice assistants | `garage-door home-assistant`, on the Pi or any machine that can reach the server and the MQTT broker | [Home Assistant](#home-assistant) |
| Node-RED | A `garage-door` node that takes open and close messages and emits the door's state | Your Node-RED install | [Node-RED](#node-red) |

## Install

Runs on Raspberry Pi OS Bookworm or later, 32 or 64-bit, on any Pi that can run Node.js 22 (not the original Pi Zero or Pi 1). Buster is too old: Node.js 22 needs a newer C++ runtime than it has.

Requires Node.js 22 or later, which is newer than the version Raspberry Pi OS packages. This installs the latest official Node.js 22 build for your Pi into `/usr/local`:

```bash
ARCH=$(uname -m | sed 's/aarch64/arm64/')
FILE=$(curl -s https://nodejs.org/dist/latest-v22.x/ | grep -o "node-v22[^\"]*-linux-$ARCH.tar.xz" | head -1)
curl -O "https://nodejs.org/dist/latest-v22.x/$FILE"
sudo tar -xJf "$FILE" -C /usr/local --strip-components=1
```

Then install the server:

```bash
sudo npm install -g --allow-scripts=epoll rpi-garage-door-server
```

This installs the server, the web UI and the `garage-door` command. npm compiles `epoll`, the native module that reports GPIO changes, for your Pi during install. That needs `python3`, `make` and `g++` (`sudo apt-get install build-essential python3`). npm 12 and later only run its build script when you pass `--allow-scripts=epoll`; older npm versions ignore the flag.

### Update

```bash
sudo npm update -g --allow-scripts=epoll rpi-garage-door-server
sudo systemctl restart garage-door
```

### Settings and users

Settings (`.env`), users (`users.json`) and login tokens (`userTokens.json`) live in `~/.garage-door`, outside the install folder, so updates keep them. Set `GARAGE_DOOR_HOME` to use a different folder.

Generate the secret used to sign logins. The server will not start without it:

```bash
garage-door generate-secret
```

Create users:

```bash
garage-door create-user
```

Check a username and password:

```bash
garage-door check-user
```

### Run server (not as a service)

```bash
garage-door start
```

### Moving from a release tarball install

Earlier versions were extracted from a GitHub release tarball and read their settings from the folder they were extracted to. To move to the npm package:

```bash
sudo systemctl stop garage-door
sudo npm install -g --allow-scripts=epoll rpi-garage-door-server
mkdir -p ~/.garage-door
cp /home/pi/git/rpi-garage-door/{.env,users.json,userTokens.json} ~/.garage-door/
```

then set up the service again as below, which replaces the old unit file.

### Build from source

(this can take a while on a raspberry pi)

```bash
git clone https://github.com/Roaders/rpi-garage-door.git
cd rpi-garage-door
npm install
npm run build
npm run start-prod
```

`npm run create-user`, `npm run check-user` and `npm run generate-secret` run the same commands as `garage-door`.

## Running as a service

### Setup

`garage-door systemd-unit` prints a unit that runs the server as the current user with the current Node.js. Install and enable it:

```bash
garage-door systemd-unit | sudo tee /etc/systemd/system/garage-door.service
sudo systemctl daemon-reload
sudo systemctl enable --now garage-door
```

Run these again after installing a new version of Node.js, as the unit points at the Node.js binary.

### Get Status

```bash
sudo systemctl status garage-door
```

### Start and stop

```bash
sudo systemctl stop garage-door
```
```bash
sudo systemctl start garage-door
```

### Logs

```bash
journalctl -u garage-door
```
## Home Assistant

The bridge shows the garage door in Home Assistant through [MQTT discovery](https://www.home-assistant.io/integrations/mqtt/#mqtt-discovery): it creates a "Garage Door" cover entity with its state (open, closed, opening, closing) and open and close actions, without any YAML.

You need an MQTT broker and Home Assistant's MQTT integration. The Mosquitto broker add-on in Home Assistant is the simplest.

1. Create a user for the bridge on the server:

    ```bash
    garage-door create-user
    ```

2. On the machine that runs the bridge, add its settings to `~/.garage-door/.env` (the same file as the server's when it runs on the Pi; run `garage-door generate-secret` first, as it overwrites `.env`):

    ```
    garageDoorUrl=http://localhost:3000
    garageDoorUsername=home-assistant
    garageDoorPassword=THE_PASSWORD
    mqttUrl=mqtt://homeassistant.local:1883
    mqttUsername=MQTT_USER
    mqttPassword=MQTT_PASSWORD
    ```

    `garageDoorUrl` defaults to `http://localhost:3000`. `mqttUsername` and `mqttPassword` are optional, and `discoveryPrefix` changes the discovery prefix from `homeassistant`.

3. Run it:

    ```bash
    garage-door home-assistant
    ```

    or as a service:

    ```bash
    garage-door systemd-unit home-assistant | sudo tee /etc/systemd/system/garage-door-home-assistant.service
    sudo systemctl daemon-reload
    sudo systemctl enable --now garage-door-home-assistant
    ```

The entity shows as unavailable whenever the bridge can't reach the server or the broker. The bridge logs in again by itself when its login expires.

## Node-RED

Install `node-red-contrib-rpi-garage-door` from Node-RED's palette manager, add a `garage-door` node and point its config at the server's host, port and protocol with a user created by `garage-door create-user`. See the [node's readme](node-red-contrib-garage-door/readme.md) for its messages.

## Secure Certificate

Install certbot:

```bash
sudo apt-get install certbot
```

create certificate:

```bash
sudo certbot certonly --standalone
```
(port 80 needs to be forwarded to your pi)
follow instructions

If it works we get the following message:

```
IMPORTANT NOTES:
 - Congratulations! Your certificate and chain have been saved at:
   /etc/letsencrypt/live/MYDOMAIN/fullchain.pem
   Your key file has been saved at:
   /etc/letsencrypt/live/MYDOMAIN/privkey.pem
   Your cert will expire on 2020-10-10. To obtain a new or tweaked
   version of this certificate in the future, simply run certbot
   again. To non-interactively renew *all* of your certificates, run
   "certbot renew"
```

copy `/etc/letsencrypt/live/MYDOMAIN/fullchain.pem` and `/etc/letsencrypt/live/MYDOMAIN/privkey.pem` into `~/.garage-door/.env`:

```
keyPath=/etc/letsencrypt/live/MYDOMAIN/privkey.pem
certificatePath=/etc/letsencrypt/live/MYDOMAIN/fullchain.pem
```

make cert files readable:

```bash
sudo chmod -R a+r /etc/letsencrypt/archive/MY_DOMAIN
```

edit deploy hook:

```bash
sudo nano /etc/letsencrypt/renewal/MY_DOMAIN.conf
```
and add the restart command:
```
# Options used in the renewal process
[renewalparams]
account = PRE_POPULATED
authenticator = PRE_POPULATED
server = PRE_POPULATED
renew_hook = systemctl restart garage-door
```

### Renew Certificates:

(this should happen automatically)

```bash
sudo certbot renew
```

dry run

```bash
sudo certbot renew --dry-run
```

force (to test server restart)

```bash
 sudo certbot renew --force-renewal
```
this will only work a limited number of times a day due to rate limiting. Use dry run first.


## Stuff I learnt

This app covers quite a bit of ground and in building it I had to learn a lot of stuff:

 * Controlling hardware with RPI gpio pins and sensing state (with reed switches) and using rpi camera
 * How to issue and renew secure certificates and apply them to a dynamic IP address
 * How to securely store user passwords with bcrypt
 * How to work with access tokens and renew them with refresh tokens
 * How to secure nest endpoints with authguards
 * jwt (json web tokens) for signing access and refresh tokens
 * securing angular routes with auth guards
 * setting up push messags with Socket IO and consuming from node and angular apps
 * how to setup and run an app as a linux service
 * how to write linux bash scripts
