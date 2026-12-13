import { NodeAPI, Node, NodeDef } from 'node-red';
import {
    IGarageDoorStatus,
    SocketFactory,
    AuthTokenService,
    GarageDoorHttpService,
    UPDATE_DOOR_STATUS,
    NodeTokenStore,
} from '../shared';
import { from, Observable } from 'rxjs';

export interface IGarageDoorConfigProperties extends NodeDef {
    port: number;
    host: string;
    protocol: 'http' | 'https';
}

export interface IGarageDoorConfigNode extends Node<{ username: string; password: string }> {
    doorStatus: IGarageDoorStatus | undefined;
    setStatus: (status: UPDATE_DOOR_STATUS) => Observable<IGarageDoorStatus>;
}

function getBaseUrl(properties: IGarageDoorConfigProperties) {
    return `${properties.protocol}://${properties.host}:${properties.port}`;
}

function onStatusChange(node: IGarageDoorConfigNode, status: IGarageDoorStatus) {
    node.doorStatus = status;
    node.emit('doorStatus', status);
}

module.exports = function (RED: NodeAPI) {
    function GarageDoorConfig(this: IGarageDoorConfigNode, config: IGarageDoorConfigProperties) {
        RED.nodes.createNode(this, config);

        const socketFactory = new SocketFactory(this, getBaseUrl(config));
        const authTokenService = new AuthTokenService(new NodeTokenStore());
        const httpService = new GarageDoorHttpService(authTokenService, socketFactory);
        httpService.baseUrl = getBaseUrl(config);

        this.setStatus = (status: UPDATE_DOOR_STATUS) => from(httpService.setGarageState(status));

        httpService.statusUpdatesStream().subscribe((update: IGarageDoorStatus) => onStatusChange(this, update));

        this.on('close', () => {
            socketFactory.close();
        });

        socketFactory.createSocket(() =>
            authTokenService.authToken == null
                ? httpService.login(this.credentials.username, this.credentials.password)
                : httpService.exchangeToken(),
        );
    }

    RED.nodes.registerType('garage-door-config', GarageDoorConfig, {
        credentials: {
            username: { type: 'text' },
            password: { type: 'password' },
        },
    });
};
