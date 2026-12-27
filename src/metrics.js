export const metrics = {
  connections: 0,
  balls: 0,
  replayed: 0,
  maxDeliveryMs: 0,
  errors: 0,
  ai: {},
};
export function log(event, fields = {}) {
  console.error(
    JSON.stringify({ time: new Date().toISOString(), event, ...fields }),
  );
}
export function report(error) {
  metrics.errors++;
  log("error", { code: error.code || error.name });
}
export function background(promise) {
  promise.catch(report);
}
