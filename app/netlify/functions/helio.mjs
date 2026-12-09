// Netlify Function: every API route of Helio. Pages are served as static files (see ../../../netlify.toml).
import { getStore } from '@netlify/blobs';
import { createHandler } from '../../server/src/serverless.js';

const handler = createHandler(() => ({
  db: getStore({ name: 'helio-db', consistency: 'strong' }),
  files: getStore({ name: 'helio-files', consistency: 'strong' }),
}));

export default (req) => handler(req);

export const config = {
  path: ['/api/*', '/portal-api/*', '/secure/*', '/request/create_request', '/task/*', '/__admin/*', '/files/*', '/healthz'],
};
