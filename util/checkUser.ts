import prompts from 'prompts';
import { compareSync } from 'bcryptjs';
import { dataPath } from '../shared/data-dir';
import { IUserAuth } from '../shared';
import { existsSync, readFileSync } from 'fs';
import { styleText } from 'util';

console.log(`Check user credentials:`);

function checkCredentials(username: string, password: string) {
    const usersPath = dataPath('users.json');
    let users: IUserAuth[];

    if (existsSync(usersPath)) {
        console.log(`Loading users from '${usersPath}'`);

        users = JSON.parse(readFileSync(usersPath).toString());
    } else {
        return styleText('red', `Users file not found. Exiting.`);
    }

    const user: IUserAuth | undefined = users.filter((user) => user.username === username)[0];

    if (user == null) {
        return false;
    }

    return compareSync(password, user.hash);
}

async function validateUser() {
    const { username, password } = await prompts([
        { name: 'username', type: 'text', message: 'Username:' },
        { name: 'password', type: 'password', message: 'Password:' },
    ]);

    const result = checkCredentials(username, password);

    if (typeof result === 'string') {
        console.log(result);
    } else if (!result) {
        console.log(styleText('yellow', `Username or password incorrect`));
    } else {
        console.log(styleText('green', `User successfully logged in`));
    }
}

validateUser();
