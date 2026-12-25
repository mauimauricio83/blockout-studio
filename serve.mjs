// Optional local preview server; the built file also runs by double-clicking it.
import http from 'node:http'; import { readFile } from 'node:fs/promises';
http.createServer(async (q, r) => { r.setHeader('content-type', 'text/html'); r.end(await readFile(new URL('./dist/Blockout%20Studio.html', import.meta.url))); }).listen(5199, '127.0.0.1');
