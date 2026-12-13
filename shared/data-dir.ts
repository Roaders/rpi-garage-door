import { homedir } from 'os';
import { join } from 'path';

/**
 * Folder holding .env, users.json and userTokens.json.
 * Kept outside the install folder so updating the package doesn't remove it.
 */
export const dataDir = process.env.GARAGE_DOOR_HOME || join(homedir(), '.garage-door');

export function dataPath(fileName: string): string {
    return join(dataDir, fileName);
}
