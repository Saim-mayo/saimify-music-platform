const fs = require('fs');
const path = require('path');
const express = require('express');

// Remembers where every router is mounted, Express does not tell it later.
const use = jest.spyOn(express.Router.prototype, 'use');
const app = require('../src/app');
// The admin addresses once more, for a demo account. demoAdmin.test.js checks them.
const demoAdminRoutes = require('../src/routes/demoAdmin.routes');

const listRoutes = (router, base = '') => {
   const own = router.stack
      .filter((layer) => layer.route)
      .flatMap(({ route }) => [route.path].flat().flatMap((routePath) => (
         Object.keys(route.methods).map((method) => (
            `${method.toUpperCase()} ${(base + routePath).replace(/\/$/, '')}`
         ))
      )));

   const mounted = use.mock.calls.flatMap((args, index) => {
      if (use.mock.contexts[index] !== router) return [];
      const mountPath = typeof args[0] === 'string' ? args[0] : '';
      return args.filter((handler) => handler?.stack && handler !== demoAdminRoutes)
         .flatMap((child) => listRoutes(child, base + mountPath));
   });

   return [...own, ...mounted];
};

it('docs/API.md lists every address of the app, and no other', () => {
   const text = fs.readFileSync(path.join(__dirname, '../../docs/API.md'), 'utf8');
   const documented = [...text.matchAll(/`((?:GET|POST|PUT|PATCH|DELETE) \/[^`?]*)(?:\?[^`]*)?`/g)]
      .map(([, address]) => address);

   expect(documented.sort()).toEqual(listRoutes(app.router).sort());
});
