/** Shared by the dev UI, the launcher and auth. Only canonical URL hosts qualify.
 * The socket peer is checked separately, never through a forwarding header. */
export function loopbackHost(host: string) {
  return host === "localhost" || host === "[::1]" || host === "127.0.0.1";
}

export function localDevHost(host: string, names = "") {
  if (loopbackHost(host)) return true;
  if (names && host && names.split(",").includes(host)) return true;
  if (host.startsWith("[")) {
    try {
      return (
        /^\[(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host) &&
        new URL("http://" + host).hostname === host
      );
    } catch {
      return false;
    }
  }
  const parts = host.split(".");
  if (
    parts.length !== 4 ||
    !parts.every(
      (part) =>
        String(Number(part)) === part &&
        Number(part) >= 0 &&
        Number(part) <= 255 &&
        Number.isInteger(Number(part)),
    )
  )
    return false;
  const [first, second] = parts.map(Number);
  return (
    first === 10 ||
    (first === 192 && second === 168) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254)
  );
}

export function localDevOrigin(
  headers: { host?: string; origin?: string; "sec-fetch-site"?: string },
  socket: { remoteAddress?: string; localPort?: number },
  names = "",
) {
  const peer = socket.remoteAddress?.replace(/^::ffff:/, "");
  if (
    !peer ||
    !socket.localPort ||
    !headers.host ||
    headers["sec-fetch-site"] === "cross-site"
  )
    return null;
  const peerHost = peer.includes(":") ? "[" + peer + "]" : peer;
  if (!localDevHost(peerHost)) return null;
  try {
    const url = new URL("http://" + headers.host);
    if (
      !localDevHost(url.hostname, names) ||
      (loopbackHost(url.hostname) && !loopbackHost(peerHost)) ||
      headers.host !== url.host ||
      (url.port || "80") !== String(socket.localPort) ||
      (headers.origin !== undefined && headers.origin !== url.origin)
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}
