#!/usr/bin/env node
import { join } from 'path';
import { userInfo } from 'os';
import { dataDir } from '../shared/data-dir';

// commands load their modules only when run; the server is built by nest, separately from these scripts, so it's loaded by path
/* eslint-disable @typescript-eslint/no-require-imports */
const commands: Record<string, () => void> = {
    start: () => require(join(__dirname, '../garage-door-server/src/main.js')),
    'create-user': () => require('./createUser'),
    'check-user': () => require('./checkUser'),
    'generate-secret': () => require('./generateSecret'),
    'home-assistant': () => require('../home-assistant'),
    'systemd-unit': () => console.log(systemdUnit(process.argv[3] === 'home-assistant')),
};

function systemdUnit(homeAssistant: boolean): string {
    return `[Unit]
Description=RPI Garage Door${homeAssistant ? ' Home Assistant bridge' : ''}
After=network-online.target
Wants=network-online.target

[Service]
ExecStart="${process.execPath}" "${__filename}" ${homeAssistant ? 'home-assistant' : 'start'}
WorkingDirectory=${dataDir}
Restart=always
SyslogIdentifier=garage-door${homeAssistant ? '-home-assistant' : ''}
User=${userInfo().username}
Environment=NODE_ENV=production
Environment="GARAGE_DOOR_HOME=${dataDir}"

[Install]
WantedBy=multi-user.target`;
}

const command = commands[process.argv[2]];

if (command != null) {
    command();
} else {
    console.log(`Usage: garage-door <command>

Commands:
  start            run the server
  create-user      add a user who can log in
  check-user       check a username and password
  generate-secret  create the jwt secret the server needs
  home-assistant   connect the garage door to Home Assistant over MQTT
  systemd-unit     print a systemd unit that runs the server as a service
                   (systemd-unit home-assistant: one for the Home Assistant bridge)

Settings and users are read from '${dataDir}' (set GARAGE_DOOR_HOME to change it).`);
    process.exitCode = process.argv[2] == null ? 0 : 1;
}
