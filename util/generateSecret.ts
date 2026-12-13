import prompts from 'prompts';
import { styleText } from 'util';
import { dataDir, dataPath } from '../shared/data-dir';
import { mkdirSync, writeFileSync } from 'fs';
import { randomBytes } from 'crypto';

console.log(`Generating jwt secret...`);

async function createUser() {
    const responses = await prompts([
        { name: `confirm`, type: `confirm`, message: `This will overwrite any existing '.env' file. Continue?` },
    ]);

    if (!responses.confirm) {
        console.log(styleText('red', `Exiting.`));
        return;
    }

    const envPath = dataPath('.env');
    const secret = randomBytes(32).toString('hex');

    mkdirSync(dataDir, { recursive: true });
    console.log(`Writing jwt secret to: '${envPath}'`);
    writeFileSync(envPath, `jwtSecret=${secret}`);
}

createUser();
