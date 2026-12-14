import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { MODE } from '../contracts';

// physical header pin to BCM GPIO number, for every Pi from board revision 2 onwards
const physicalToBcm: Record<number, number> = {
    3: 2,
    5: 3,
    7: 4,
    8: 14,
    10: 15,
    11: 17,
    12: 18,
    13: 27,
    15: 22,
    16: 23,
    18: 24,
    19: 10,
    21: 9,
    22: 25,
    23: 11,
    24: 8,
    26: 7,
    29: 5,
    31: 6,
    32: 12,
    33: 13,
    35: 19,
    36: 16,
    37: 26,
    38: 20,
    40: 21,
};

/**
 * The sysfs number of the Pi's first header GPIO.
 * Kernels before 6.6 fixed this at 0; later kernels number GPIOs from the main GPIO chip's base, usually 512.
 */
export function getGpioBase(sysfsPath = '/sys/class/gpio'): number {
    if (!existsSync(sysfsPath)) {
        return 0;
    }

    const chips = readdirSync(sysfsPath)
        .filter((name) => name.startsWith('gpiochip'))
        .map((name) => ({
            label: readFileSync(join(sysfsPath, name, 'label'), 'utf8').trim(),
            base: parseInt(readFileSync(join(sysfsPath, name, 'base'), 'utf8'), 10),
        }));

    // the header is on pinctrl-rp1 on a Pi 5, and on pinctrl-bcm2835 or pinctrl-bcm2711 on earlier models
    const header =
        chips.find((chip) => chip.label.startsWith('pinctrl-rp1')) ??
        chips.find((chip) => chip.label.startsWith('pinctrl-bcm'));

    return header?.base ?? 0;
}

export function getSysfsGpioNumber(pin: number, mode: MODE, base: number): number {
    const bcm = mode === 'mode_bcm' ? pin : physicalToBcm[pin];

    if (bcm == null) {
        throw new Error(`Pin ${pin} is not a GPIO pin`);
    }

    return base + bcm;
}
