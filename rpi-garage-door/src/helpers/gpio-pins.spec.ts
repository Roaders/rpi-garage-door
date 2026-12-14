import { afterEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { getGpioBase, getSysfsGpioNumber } from './gpio-pins';

describe('gpio-pins', () => {
    let sysfs: string;

    function fakeSysfs(chips: Record<string, { label: string; base: number }>) {
        sysfs = mkdtempSync(join(tmpdir(), 'gpio-'));
        for (const [name, chip] of Object.entries(chips)) {
            mkdirSync(join(sysfs, name));
            writeFileSync(join(sysfs, name, 'label'), `${chip.label}\n`);
            writeFileSync(join(sysfs, name, 'base'), `${chip.base}\n`);
        }
        return sysfs;
    }

    afterEach(() => rmSync(sysfs, { recursive: true, force: true }));

    describe('getGpioBase', () => {
        it('uses the header chip, not the first chip listed', () => {
            // kernel 6.6+ on a Pi 3: the firmware expander sorts first
            const path = fakeSysfs({
                gpiochip100: { label: 'raspberrypi-exp-gpio', base: 100 },
                gpiochip512: { label: 'pinctrl-bcm2835', base: 512 },
            });

            expect(getGpioBase(path)).toBe(512);
        });

        it('uses the RP1 chip on a Pi 5', () => {
            const path = fakeSysfs({
                gpiochip512: { label: 'pinctrl-bcm2712', base: 512 },
                gpiochip571: { label: 'pinctrl-rp1', base: 571 },
            });

            expect(getGpioBase(path)).toBe(571);
        });

        it('is 0 on kernels before 6.6 and without sysfs GPIO', () => {
            const path = fakeSysfs({ gpiochip0: { label: 'pinctrl-bcm2835', base: 0 } });

            expect(getGpioBase(path)).toBe(0);
            expect(getGpioBase(join(path, 'missing'))).toBe(0);
        });
    });

    describe('getSysfsGpioNumber', () => {
        it('maps physical pins to BCM numbers and adds the base', () => {
            expect(getSysfsGpioNumber(11, 'mode_rpi', 512)).toBe(529);
            expect(getSysfsGpioNumber(13, 'mode_rpi', 0)).toBe(27);
            expect(getSysfsGpioNumber(11, 'mode_bcm', 512)).toBe(523);
        });

        it('rejects pins that are not GPIOs', () => {
            expect(() => getSysfsGpioNumber(1, 'mode_rpi', 0)).toThrow('Pin 1 is not a GPIO pin');
        });
    });
});
