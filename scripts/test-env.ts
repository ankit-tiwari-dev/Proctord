/**
 * Loaded before every test file (`--import` in the test scripts). A server built without injected settings reads
 * process.env, so a developer's own PROCTORD_IN_CONTAINER or PROCTORD_DEV_ORIGIN would change what the gate
 * accepts in a test. Each test process starts without them.
 */
for (const name of ["PROCTORD_IN_CONTAINER", "PROCTORD_DEV_ORIGIN"]) {
  delete process.env[name];
}
