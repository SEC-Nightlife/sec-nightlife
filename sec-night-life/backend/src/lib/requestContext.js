import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runWithRequestContext(req, next) {
  const native = req?.get?.('x-sec-native') === '1';
  storage.run({ native }, () => next());
}

export function isNativeCheckoutRequest() {
  return storage.getStore()?.native === true;
}
