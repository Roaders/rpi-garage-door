// This file is replaced by environment.prod.ts in production builds (see `fileReplacements` in angular.json).

export const environment = {
    production: false,
    // socket.io is proxied to the local server by proxy.conf.json
    updatesUrl: `${location.protocol}//${location.host}`,
};
