// Sends a file as the answer to a request.
//
// pipeline, not pipe: when the phone hangs up part-way, pipe leaves the file open for good, and
// a file that can't be read throws where nobody catches it. Enough of either ends the server.
import fs from 'node:fs';
import { pipeline } from 'node:stream';

export function sendFile(file, res) {
  pipeline(fs.createReadStream(file), res, (err) => { if (err) res.destroy(); });
}
