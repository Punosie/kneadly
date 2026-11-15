/**
 * Single source of "now" for business logic. Production always uses the real time; the seed
 * script moves the clock to build realistic history through the same services the app uses.
 */
let override: Date | null = null;

export function now(): Date {
  return override ? new Date(override.getTime()) : new Date();
}

export function setClock(d: Date | null): void {
  override = d ? new Date(d.getTime()) : null;
}
