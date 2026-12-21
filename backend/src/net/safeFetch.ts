import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';

// Downloads a recording from an address a customer gave us. The server sits inside a private network, so without these checks
// "download this URL" would let anyone read internal services: https only, public addresses only (checked at connect time, so a
// DNS answer cannot change in between), every redirect re-checked, and hard limits on size and time.
const blocked = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) blocked.addSubnet(a, p, 'ipv4');
const publicV6 = new net.BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
const badV6 = new net.BlockList();
for (const [a, p] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) badV6.addSubnet(a, p, 'ipv6');

export function isPublicAddress(ip: string): boolean {
  const v = net.isIP(ip);
  if (v === 4) return !blocked.check(ip, 'ipv4');
  if (v === 6) return publicV6.check(ip, 'ipv6') && !badV6.check(ip, 'ipv6');
  return false;
}

export class DownloadError extends Error {
  constructor(message: string, public retryable = false) { super(message); }
}

const lookup: net.LookupFunction = (host, opts, cb) => {
  dns.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err, '', 4);
    const addrs = list as dns.LookupAddress[];
    if (!addrs.length || addrs.some((a) => !isPublicAddress(a.address))) return cb(new DownloadError('That address is not on the public internet.'), '', 4);
    if ((opts as dns.LookupOptions).all) return (cb as any)(null, addrs);
    cb(null, addrs[0].address, addrs[0].family);
  });
};

export async function downloadAudio(url: string, opts: { maxBytes: number; headers?: Record<string, string>; timeoutMs?: number }): Promise<{ buf: Buffer; contentType: string; finalUrl: string }> {
  let target: URL;
  try { target = new URL(url); } catch { throw new DownloadError('That is not a valid link.'); }
  const origin = target.host;
  const deadline = Date.now() + (opts.timeoutMs ?? 60_000);
  for (let hop = 0; hop < 6; hop += 1) {
    if (target.protocol !== 'https:') throw new DownloadError('The recording link must start with https://');
    const host = target.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !isPublicAddress(host)) throw new DownloadError('That address is not on the public internet.');
    const r = await once(target, target.host === origin ? opts.headers : undefined, opts.maxBytes, deadline); // credentials never follow a redirect to another host
    if ('location' in r) { target = new URL(r.location, target); continue; }
    return { ...r, finalUrl: target.toString() };
  }
  throw new DownloadError('The recording link redirects too many times.');
}

function once(url: URL, headers: Record<string, string> | undefined, maxBytes: number, deadline: number): Promise<{ location: string } | { buf: Buffer; contentType: string }> {
  return new Promise((ok, no) => {
    const req = https.get(url, { headers: { 'User-Agent': 'CallAutopsy', ...headers }, lookup }, (res) => {
      const s = res.statusCode ?? 0;
      if (s >= 300 && s < 400 && res.headers.location) { res.destroy(); return ok({ location: res.headers.location }); }
      if (s !== 200) {
        res.destroy();
        return no(new DownloadError(s === 401 || s === 403 ? 'The recording could not be downloaded: access was refused. Check the saved credentials.' : `The recording could not be downloaded (status ${s}).`, s === 404 || s === 429 || s >= 500));
      }
      const tooBig = () => { res.destroy(); no(new DownloadError(`The recording is larger than ${Math.round(maxBytes / 1048576)} MB.`)); };
      if (Number(res.headers['content-length'] ?? 0) > maxBytes) return tooBig();
      const parts: Buffer[] = [];
      let n = 0;
      res.on('data', (c: Buffer) => { n += c.length; if (n > maxBytes) return tooBig(); parts.push(c); });
      res.on('end', () => ok({ buf: Buffer.concat(parts), contentType: String(res.headers['content-type'] ?? '') }));
      res.on('error', no);
    });
    const t = setTimeout(() => req.destroy(new DownloadError('The recording took too long to download.', true)), Math.max(1, deadline - Date.now()));
    req.on('close', () => clearTimeout(t));
    req.on('error', (e) => no(e instanceof DownloadError ? e : new DownloadError(`The recording could not be downloaded (${(e as any).code ?? e.message}).`, true)));
  });
}
