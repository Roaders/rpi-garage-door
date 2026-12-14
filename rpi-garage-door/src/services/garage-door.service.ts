import { IGarageDoorStatus, UPDATE_DOOR_STATUS, DOOR_STATUS } from '../../../shared';
import { AsyncIterableServiceFactory, AsyncIterableService } from './async-iterable.service';
import { BinaryValue, Gpio } from 'onoff';
import { combineLatest, from, Observable, lastValueFrom } from 'rxjs';
import { take, map, tap, delay, mergeMap } from 'rxjs/operators';
import { getStatus } from '../helpers/status-helper';
import { getGpioBase, getSysfsGpioNumber } from '../helpers/gpio-pins';
import { IGarageDoorOptions } from '../contracts';

function unsupportedWrite(state: never): IGarageDoorStatus {
    throw new Error(`Could not set door status to '${state}'`);
}

const defaultOptions: IGarageDoorOptions = {
    buttonPressInterval: 1000,
    pinAddressingMode: 'mode_rpi',
    buttonPressRelayPin: 11,
    openButtonPressRelayPin: 12,
    twoButtonMode: true,
    doorOpenSwitchPin: 13,
    doorClosedSwitchPin: 15,
    stateChangeDelay: 2000,
    invertRelayControl: false,
    doorTimeout: 30000,
};

export class GarageDoorService {
    private readonly _options: IGarageDoorOptions;
    private _status: IGarageDoorStatus | undefined;

    constructor(factory: AsyncIterableServiceFactory<IGarageDoorStatus>, options?: Partial<IGarageDoorOptions>) {
        this.events = factory.create();
        this._options = { ...defaultOptions, ...options };

        const base = getGpioBase();
        const createPin = (pin: number, direction: 'in' | 'high' | 'low') =>
            new Gpio(
                getSysfsGpioNumber(pin, this._options.pinAddressingMode, base),
                direction,
                direction === 'in' ? 'both' : 'none',
            );

        this._doorOpenSwitch = createPin(this._options.doorOpenSwitchPin, 'in');
        this._doorClosedSwitch = createPin(this._options.doorClosedSwitchPin, 'in');
        const relayOff = this._options.invertRelayControl ? 'high' : 'low';
        this._closeRelay = createPin(this._options.buttonPressRelayPin, relayOff);
        this._openRelay = this._options.twoButtonMode
            ? createPin(this._options.openButtonPressRelayPin, relayOff)
            : this._closeRelay;

        new Observable<void>((subscriber) => {
            const onChange = (error: Error | null | undefined) =>
                error ? console.error(`GarageDoorService: switch error: ${error}`) : subscriber.next();
            this._doorOpenSwitch.watch(onChange);
            this._doorClosedSwitch.watch(onChange);
        })
            .pipe(
                delay(this._options.stateChangeDelay),
                mergeMap(() => this.onStatusUpdate()),
            )
            .subscribe();

        this.updateStatusFromPins().subscribe();
    }

    private readonly _doorOpenSwitch: Gpio;
    private readonly _doorClosedSwitch: Gpio;
    private readonly _closeRelay: Gpio;
    private readonly _openRelay: Gpio;

    public readonly events: AsyncIterableService<IGarageDoorStatus>;

    public async getState(): Promise<IGarageDoorStatus> {
        return lastValueFrom(
            combineLatest([this.readPin(this._doorOpenSwitch), this.readPin(this._doorClosedSwitch)]).pipe(
                map(([doorOpen, doorClosed]) => getStatus(doorOpen, doorClosed, this._status?.status)),
                map<DOOR_STATUS, IGarageDoorStatus>((status) => ({ status })),
            ),
        );
    }

    public setState(value: IGarageDoorStatus<UPDATE_DOOR_STATUS>): IGarageDoorStatus {
        let status: IGarageDoorStatus;
        switch (value.status) {
            case 'OPEN':
                if (this._status?.status === 'OPEN') {
                    return this._status;
                }
                status = { status: 'OPENING' };
                break;

            case 'CLOSED':
                if (this._status?.status === 'CLOSED') {
                    return this._status;
                }
                status = { status: 'CLOSING' };
                break;

            default:
                return unsupportedWrite(value.status);
        }

        if (this._status?.status != 'OPENING' && this._status?.status != 'CLOSING') {
            this.pressButton(value.status);
        }

        this.status = status;
        return status;
    }

    private updateStatusFromPins() {
        return from(this.getState()).pipe(tap((state) => (this.status = state)));
    }

    private onStatusUpdate() {
        return from(this.getState()).pipe(
            tap((status) => {
                if (this._doorMovementTimeoutReference != null) {
                    switch (status.status) {
                        case 'CLOSED':
                        case 'OPEN':
                            clearTimeout(this._doorMovementTimeoutReference);
                            this._doorMovementTimeoutReference = undefined;
                            break;
                    }
                }

                if (this._status?.status != status.status) {
                    if (this._status?.status === 'OPENING' && status.status === 'CLOSED') {
                        this.pressButton('OPEN');
                    } else if (this._status?.status === 'CLOSING' && status.status === 'OPEN') {
                        this.pressButton('CLOSED');
                    } else {
                        this.status = status;
                    }
                }
            }),
        );
    }

    private set status(value: IGarageDoorStatus) {
        this._status = value;
        this.events.emit(value);
    }

    private pressButton(value: UPDATE_DOOR_STATUS) {
        const relay = value === 'OPEN' ? this._openRelay : this._closeRelay;
        const on: BinaryValue = this._options.invertRelayControl ? 0 : 1;
        const off: BinaryValue = this._options.invertRelayControl ? 1 : 0;

        // Set relay to on
        return lastValueFrom(
            from(relay.write(on)).pipe(
                // wait for delay
                delay(this._options.buttonPressInterval),
                //set relay to off
                mergeMap(() => from(relay.write(off))),
                tap(() => {
                    this._doorMovementTimeoutReference = setTimeout(
                        () => this.handleTimeout(),
                        this._options.doorTimeout,
                    );
                }),
            ),
        );
    }

    private handleTimeout() {
        this._doorMovementTimeoutReference = undefined;
        this._status = undefined;

        this.updateStatusFromPins().subscribe();
    }

    private _doorMovementTimeoutReference: NodeJS.Timeout | undefined;

    private readPin(pin: Gpio): Observable<boolean> {
        return from(pin.read()).pipe(
            take(1),
            map((value) => value === 1),
        );
    }
}
