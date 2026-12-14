import { execFile } from 'child_process';
import { join } from 'path';
import { promisify } from 'util';

const run = promisify(execFile);

// rpicam-still on current Raspberry Pi OS, libcamera-still on Bullseye, raspistill on Buster and earlier
const captureCommands = ['rpicam-still', 'libcamera-still', 'raspistill'];

export class PiCameraFactory {
    private captureCommand: string | undefined;

    constructor(public readonly imagesFolder: string) {}

    create(fileName: string) {
        const output = join(this.imagesFolder, fileName);
        return { snap: () => this.capture(output) };
    }

    private async capture(output: string): Promise<void> {
        for (const command of this.captureCommand != null ? [this.captureCommand] : captureCommands) {
            try {
                // these tools log to stderr even when they succeed, so only the exit code counts
                await run(command, ['--nopreview', '--output', output]);
                this.captureCommand = command;
                return;
            } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
                    throw error;
                }
            }
        }

        throw new Error(`No camera command found (tried ${captureCommands.join(', ')})`);
    }
}
