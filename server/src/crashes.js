// What happens to an error nobody caught.
//
// A promise that failed on its way (a push that couldn't be sent, say) is written down and the
// server goes on. Anything else may have left a change half made, so it is written down and the
// server stops: the service starts it again, and phones reconnect by themselves.
export function watchForCrashes(proc = process, log = console) {
  proc.on('unhandledRejection', (reason) => {
    log.error(`${new Date().toISOString()} A promise failed and nobody handled it:`, reason);
  });
  proc.on('uncaughtException', (err) => {
    log.error(`${new Date().toISOString()} Stopping after an error nobody caught:`, err);
    proc.exit(1);
  });
}
