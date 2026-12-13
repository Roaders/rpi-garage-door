import { config } from 'dotenv';
import { dataPath } from '../../shared/data-dir';

// imported first by main.ts so the settings are in process.env before any other module reads them
config({ path: dataPath('.env'), quiet: true });
