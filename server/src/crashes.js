// What happens to an error nobody caught.
//
// A promise that failed on its way (a push that couldn't be sent, say) is written down and the
// server goes on. Anything else may have left a change half made, so it is written down and the
// server stops: the service starts it again, and phones reconnect by themselves.
// record(err, where): also written where it can be read later (evidence.js), when given.
export function watchForCrashes(proc = process, log = console, record = null) {
  const keep = (err, where) => { try { if (record) record(err, where); } catch { /* the log has it */ } };
  proc.on('unhandledRejection', (reason) => {
    log.error(`${new Date().toISOString()} A promise failed and nobody handled it:`, reason);
    keep(reason, 'a promise nobody handled');
  });
  proc.on('uncaughtException', (err) => {
    log.error(`${new Date().toISOString()} Stopping after an error nobody caught:`, err);
    keep(err, 'an error nobody caught: the server stopped');
    proc.exit(1);
  });
}
