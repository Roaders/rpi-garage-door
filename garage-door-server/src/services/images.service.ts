import { Injectable, Optional } from '@nestjs/common';
import { IGarageDoorStatus, DOOR_STATUS, isDefined, IStatusChangeImage } from '../../../shared/contracts';
import { GarageDoorService } from '../../../rpi-garage-door/src';
import { Observable, from, defer, Subject, EMPTY, of } from 'rxjs';
import { mergeMap, catchError, map, distinctUntilKeyChanged, filter, shareReplay, tap } from 'rxjs/operators';
import { PiCameraFactory } from '../factory';
import { promises as fsPromises } from 'fs';
import { createImageDTO } from '../helpers';

const imageFileNameRegExp = /^(\d+)_(\w+).jpg$/;

@Injectable()
export class ImagesService {
    private readonly _statusSubject = new Subject<IGarageDoorStatus<DOOR_STATUS>>();

    private _snapInProgress: Observable<string> | undefined;

    private readonly _snapSubject = new Subject<IStatusChangeImage>();

    public get snapStream() {
        return this._snapSubject.asObservable();
    }

    constructor(
        private garageDoorService: GarageDoorService,
        @Optional() private cameraFactory?: PiCameraFactory,
    ) {
        this.listenForEvents();

        this.startStream().subscribe((image) => this._snapSubject.next(image));
    }

    public newImage(): Observable<IStatusChangeImage> {
        return from(this.garageDoorService.getState()).pipe(
            mergeMap((state) => this.snap(state)),
            map((imageName) => imageFileNameRegExp.exec(imageName)),
            map(createImageDTO),
            filter(isDefined),
            tap((image) => this._snapSubject.next(image)),
        );
    }

    public getImages(maxCount = 10, before?: number): Observable<IStatusChangeImage[]> {
        const imagesFolder = this.cameraFactory?.imagesFolder;

        if (imagesFolder == null) {
            return of([]);
        }
        return from(fsPromises.readdir(imagesFolder)).pipe(
            map((images) =>
                images
                    .map((imageName) => imageFileNameRegExp.exec(imageName))
                    .map(createImageDTO)
                    .filter(isDefined)
                    .sort((one, two) => two.timestamp - one.timestamp)
                    .filter((image) => before == null || image.timestamp < before)
                    .slice(0, maxCount),
            ),
        );
    }

    private startStream(): Observable<IStatusChangeImage> {
        return this._statusSubject.pipe(
            distinctUntilKeyChanged('status'),
            mergeMap((status) => this.onStatusUpdate(status), 1),
            map((imageName) => imageFileNameRegExp.exec(imageName)),
            map(createImageDTO),
            filter(isDefined),
            catchError((e) => {
                console.error(`Error taking photo: ${e}`);
                return this.startStream();
            }),
        );
    }

    private onStatusUpdate(status: IGarageDoorStatus) {
        return this.snap(status);
    }

    public snap(status: IGarageDoorStatus): Observable<string> {
        if (this._snapInProgress != null) {
            return this._snapInProgress;
        }

        const cameraFactory = this.cameraFactory;
        if (cameraFactory == null) {
            return EMPTY;
        }

        const snapInProgress = defer(() => {
            const fileName = `${Date.now()}_${status.status}.jpg`;
            return from(cameraFactory.create(fileName).snap()).pipe(
                tap(() => (this._snapInProgress = undefined)),
                map(() => fileName),
            );
        }).pipe(shareReplay(1));

        this._snapInProgress = snapInProgress;

        return snapInProgress;
    }

    private async listenForEvents() {
        for await (const event of this.garageDoorService.events) {
            this._statusSubject.next(event);
        }
    }
}
