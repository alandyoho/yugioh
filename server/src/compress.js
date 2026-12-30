// Smaller answers: a duel is well over 100 KB of JSON, and most of a phone's wait is sending it.
import zlib from 'node:zlib';

const WORTH_IT = 1024; // bytes: anything smaller fits in one packet anyway

export function sendJson(res, status, json) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Accept-Encoding' };
  let body = Buffer.from(json);
  const accepts = String((res.req && res.req.headers['accept-encoding']) || '');
  if (body.length >= WORTH_IT && /\bgzip\b(?!\s*;\s*q=0(\.0*)?\s*(,|$))/i.test(accepts)) {
    body = zlib.gzipSync(body, { level: 4 });
    headers['Content-Encoding'] = 'gzip';
  }
  res.writeHead(status, { ...headers, 'Content-Length': body.length });
  res.end(body);
}

// Live updates, for the clients that ask for it (Android and browsers; iPhones don't).
export const LIVE_COMPRESSION = {
  threshold: WORTH_IT,
  zlibDeflateOptions: { level: 4 },
  serverNoContextTakeover: true, // no memory kept per phone between messages
  clientNoContextTakeover: true,
};
// The practice bot runs on this machine, where compressing would only cost time. Phones come
// through the public address, which adds X-Forwarded-For.
export const acceptsLiveCompression = (req) => !!req.headers['x-forwarded-for'];
