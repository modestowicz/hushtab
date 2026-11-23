#!/usr/bin/env node
// @ts-check
'use strict';

const { createServer } = require('../lib/server');

const { HUSHTAB_TOKEN, HUSHTAB_PORT = '8931', HUSHTAB_HOST = '127.0.0.1', HUSHTAB_WORKSPACE = '/workspace' } = process.env;
if (!HUSHTAB_TOKEN) {
  console.error('hushtab-server: HUSHTAB_TOKEN is required');
  process.exit(1);
}
const server = createServer({ token: HUSHTAB_TOKEN, workspace: HUSHTAB_WORKSPACE });
server.listen(Number(HUSHTAB_PORT), HUSHTAB_HOST, () => console.log(`hushtab-server listening on ${HUSHTAB_HOST}:${HUSHTAB_PORT}`));
