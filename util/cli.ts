#!/usr/bin/env node
import { join } from 'path';
import { userInfo } from 'os';
import { dataDir } from '../shared/data-dir';

// the server is built by nest, separately from these scripts, so it's loaded by path
const commands: Record<string, () => void> = {
    start: () => require(join(__dirname, '../garage-door-server/src/main.js')),
    'create-user': () => require('./createUser'),
    'check-user': () => require('./checkUser'),
    'generate-secret': () => require('./generateSecret'),
    'systemd-unit': () => console.log(systemdUnit()),
};

function systemdUnit(): string {
    return `[Unit]
Description=RPI Garage Door
After=network-online.target
Wants=network-online.target

[Service]
ExecStart="${process.execPath}" "${__filename}" start
WorkingDirectory=${dataDir}
Restart=always
SyslogIdentifier=garage-door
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
  systemd-unit     print a systemd unit that runs the server as a service

Settings and users are read from '${dataDir}' (set GARAGE_DOOR_HOME to change it).`);
    process.exitCode = process.argv[2] == null ? 0 : 1;
}
