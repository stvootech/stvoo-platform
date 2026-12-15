// Shared defaults for hosted tenant/admin and central database clients.
// Explicit connection-string settings retain precedence.
export function databaseClientUrl(value, connectionLimit = 3) {
  const url = new URL(value);
  for (const [key, setting] of Object.entries({ connection_limit: connectionLimit, pool_timeout: 5, connect_timeout: 5, socket_timeout: 15 })) {
    if (!url.searchParams.has(key)) url.searchParams.set(key, String(setting));
  }
  return url.href;
}
