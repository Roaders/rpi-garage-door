import { config } from 'dotenv';
import { connect } from 'mqtt';
import {
    AuthTokenService,
    DOOR_STATUS,
    GarageDoorHttpService,
    NodeTokenStore,
    SocketFactory,
    printError,
} from '../shared';
import { dataPath } from '../shared/data-dir';

config({ path: dataPath('.env'), quiet: true });

const garageDoorUrl = process.env.garageDoorUrl || 'http://localhost:3000';
const { garageDoorUsername, garageDoorPassword, mqttUrl, mqttUsername, mqttPassword } = process.env;

if (!garageDoorUsername || !garageDoorPassword || !mqttUrl) {
    console.error(`garageDoorUsername, garageDoorPassword and mqttUrl must be defined in '${dataPath('.env')}'`);
    process.exit(1);
}

const login = () => httpService.login(garageDoorUsername, garageDoorPassword);

const uniqueId = 'rpi_garage_door';
const stateTopic = 'rpi-garage-door/state';
const commandTopic = 'rpi-garage-door/set';
const availabilityTopic = 'rpi-garage-door/availability';
const discoveryTopic = `${process.env.discoveryPrefix || 'homeassistant'}/cover/${uniqueId}/config`;

const discoveryConfig = {
    name: null,
    unique_id: uniqueId,
    device_class: 'garage',
    command_topic: commandTopic,
    state_topic: stateTopic,
    availability_topic: availabilityTopic,
    payload_stop: null,
    device: {
        identifiers: [uniqueId],
        name: 'Garage Door',
        manufacturer: 'rpi-garage-door',
        model: 'Raspberry Pi Garage Door Opener',
    },
};

function toCoverState(status: DOOR_STATUS): string {
    switch (status) {
        case 'OPEN':
            return 'open';
        case 'CLOSED':
            return 'closed';
        case 'OPENING':
            return 'opening';
        case 'CLOSING':
            return 'closing';
        case 'UNKNOWN':
            return 'None';
    }
}

/**
 * Refresh tokens expire, so log in again when exchanging the token fails.
 * GarageDoorHttpService uses exchangeToken for both socket reconnects and HTTP retries.
 */
class BridgeHttpService extends GarageDoorHttpService {
    public exchangeToken() {
        return super.exchangeToken().catch(login);
    }
}

const socketFactory = new SocketFactory(console, garageDoorUrl);
const authTokenService = new AuthTokenService(new NodeTokenStore());
const httpService = new BridgeHttpService(authTokenService, socketFactory);
httpService.baseUrl = garageDoorUrl;

const mqttClient = connect(mqttUrl, {
    username: mqttUsername,
    password: mqttPassword,
    will: { topic: availabilityTopic, payload: 'offline', qos: 1, retain: true },
});

let available = false;
let coverState: string | undefined;

function publish(topic: string, message: string) {
    if (mqttClient.connected) {
        mqttClient.publish(topic, message, { qos: 1, retain: true });
    }
}

function setAvailable(value: boolean) {
    available = value;
    publish(availabilityTopic, available ? 'online' : 'offline');
}

mqttClient.on('connect', () => {
    console.log(`Connected to MQTT broker ${mqttUrl}`);
    publish(discoveryTopic, JSON.stringify(discoveryConfig));
    setAvailable(available);
    if (coverState != null) {
        publish(stateTopic, coverState);
    }
    mqttClient.subscribe(commandTopic, { qos: 1 });
});

mqttClient.on('error', (error) => console.error(`MQTT error: ${printError(error)}`));

mqttClient.on('message', (topic, payload, packet) => {
    if (topic !== commandTopic) {
        return;
    }

    // the broker replays a retained command on every reconnect, which would open or close the door each time
    if (packet.retain) {
        console.warn(`Ignoring retained command on '${commandTopic}'`);
        return;
    }

    const command = payload.toString();
    if (command !== 'OPEN' && command !== 'CLOSE') {
        console.warn(`Ignoring unknown command '${command}'`);
        return;
    }

    httpService
        .setGarageState(command === 'OPEN' ? 'OPEN' : 'CLOSED')
        .catch((error) => console.error(`Could not ${command} door: ${printError(error)}`));
});

socketFactory.socketStream.subscribe((socket) => {
    socket.on('connect', () => setAvailable(true));
    socket.on('disconnect', () => setAvailable(false));
});

httpService.statusUpdatesStream().subscribe((update) => {
    coverState = toCoverState(update.status);
    publish(stateTopic, coverState);
});

socketFactory.createSocket(login);

function shutdown() {
    socketFactory.close();
    setAvailable(false);
    mqttClient.end(false, {}, () => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
