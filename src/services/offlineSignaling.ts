import { DeviceType } from '../types/vortexx';

export interface OfflineSignalPacket {
  k: 'O' | 'A';
  d: string;
  n: string;
  t: DeviceType;
  u: string;
  p: string;
  f: string;
  s: 'actpass' | 'active' | 'passive';
  m: string;
  sp: number;
  mm: number;
  c: string[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(binary);
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64u.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function hexFingerprintToBase64Url(hexColon: string): string {
  const parts = hexColon.trim().split(':');
  if (parts.length !== 32) return hexColon.trim();
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    const val = Number.parseInt(parts[i], 16);
    if (Number.isNaN(val)) return hexColon.trim();
    bytes[i] = val;
  }
  return bytesToBase64Url(bytes);
}

function base64UrlToHexFingerprint(compact: string): string {
  if (compact.includes(':')) return compact;
  const bytes = base64UrlToBytes(compact);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(':');
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const work = (async () => {
      const cs = new CompressionStream('deflate-raw');
      const writer = cs.writable.getWriter();
      await writer.write(input as unknown as BufferSource);
      await writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return new Uint8Array(buf);
    })();
    const timeout = new Promise<null>((resolve) => {
      setTimeout(() => resolve(null), 600);
    });
    return await Promise.race([work, timeout]);
  } catch {
    return null;
  }
}

async function inflateRaw(input: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream unavailable');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  await writer.write(input as unknown as BufferSource);
  await writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

function scoreCandidate(candLine: string): { key: string; clean: string; score: number } | null {
  const stripped = candLine.replace(/^a=/, '').trim();
  const match = stripped.match(
    /^candidate:(\S+)\s+(\d+)\s+(\S+)\s+(\d+)\s+(\S+)\s+(\d+)\s+typ\s+(\S+)(.*)$/i
  );
  if (!match) return null;

  const [, foundation, component, proto, priority, ip, port, typ, rest] = match;
  if (proto.toLowerCase() !== 'udp') return null;
  if (ip === '0.0.0.0' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('169.254.')) {
    return null;
  }

  let raddrPart = '';
  const raddrMatch = rest.match(/\braddr\s+(\S+)\s+rport\s+(\d+)/i);
  if (raddrMatch) {
    raddrPart = ` raddr ${raddrMatch[1]} rport ${raddrMatch[2]}`;
  }

  const clean = `candidate:${foundation} ${component} udp ${priority} ${ip} ${port} typ ${typ}${raddrPart}`;
  const isPrivateIpv4 =
    /^192\.168\./.test(ip) || /^10\./.test(ip) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
  const isIpv4 = /^\d+\.\d+\.\d+\.\d+$/.test(ip);
  const isMdns = ip.endsWith('.local');

  let score = 10;
  if (typ === 'host' && isPrivateIpv4) score = 100;
  else if (typ === 'host' && isMdns) score = 85;
  else if (typ === 'host' && isIpv4) score = 70;
  else if (typ === 'srflx' && isIpv4) score = 50;
  else if (typ === 'host') score = 35;

  return {
    key: `${ip}:${port}`,
    clean,
    score,
  };
}

export function compactCandidates(rawCandidates: string[], limit = 4): string[] {
  const seen = new Map<string, { clean: string; score: number }>();
  for (const raw of rawCandidates) {
    const parsed = scoreCandidate(raw);
    if (!parsed) continue;
    const prev = seen.get(parsed.key);
    if (!prev || parsed.score > prev.score) {
      seen.set(parsed.key, { clean: parsed.clean, score: parsed.score });
    }
  }
  return Array.from(seen.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.clean);
}

export function extractSummaryFromSdp(sdp: string): {
  ufrag: string;
  pwd: string;
  fingerprint: string;
  setup: 'actpass' | 'active' | 'passive';
  mid: string;
  sctpPort: number;
  maxMessageSize: number;
  candidates: string[];
} {
  const lines = sdp.split(/\r?\n/);
  let ufrag = '';
  let pwd = '';
  let fingerprint = '';
  let setup: 'actpass' | 'active' | 'passive' = 'actpass';
  let mid = '0';
  let sctpPort = 5000;
  let maxMessageSize = 262144;
  const candidates: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('a=ice-ufrag:')) {
      ufrag = line.slice('a=ice-ufrag:'.length).trim();
    } else if (line.startsWith('a=ice-pwd:')) {
      pwd = line.slice('a=ice-pwd:'.length).trim();
    } else if (line.startsWith('a=fingerprint:sha-256 ')) {
      fingerprint = hexFingerprintToBase64Url(line.slice('a=fingerprint:sha-256 '.length));
    } else if (line.startsWith('a=setup:')) {
      const val = line.slice('a=setup:'.length).trim();
      if (val === 'actpass' || val === 'active' || val === 'passive') {
        setup = val;
      }
    } else if (line.startsWith('a=mid:')) {
      mid = line.slice('a=mid:'.length).trim() || '0';
    } else if (line.startsWith('a=sctp-port:')) {
      const parsed = Number.parseInt(line.slice('a=sctp-port:'.length).trim(), 10);
      if (Number.isFinite(parsed) && parsed > 0) sctpPort = parsed;
    } else if (line.startsWith('a=max-message-size:')) {
      const parsed = Number.parseInt(line.slice('a=max-message-size:'.length).trim(), 10);
      if (Number.isFinite(parsed) && parsed > 0) maxMessageSize = parsed;
    } else if (line.startsWith('a=candidate:')) {
      candidates.push(line.slice(2));
    }
  }

  return {
    ufrag,
    pwd,
    fingerprint,
    setup,
    mid,
    sctpPort,
    maxMessageSize,
    candidates,
  };
}

export function reconstructSdpFromPacket(packet: OfflineSignalPacket): string {
  const sessionId = `${Math.abs(hashCode(packet.d + packet.u))}${Date.now() % 100000}`;
  const fingerprintHex = base64UrlToHexFingerprint(packet.f);
  const candidateLines = packet.c.map((c) => `a=${c.replace(/^a=/, '')}`);

  const lines = [
    'v=0',
    `o=- ${sessionId} 2 IN IP4 127.0.0.1`,
    's=-',
    't=0 0',
    `a=group:BUNDLE ${packet.m || '0'}`,
    'a=extmap-allow-mixed',
    'a=msid-semantic: WMS',
    'm=application 9 UDP/DTLS/SCTP webrtc-datachannel',
    'c=IN IP4 0.0.0.0',
    `a=ice-ufrag:${packet.u}`,
    `a=ice-pwd:${packet.p}`,
    'a=ice-options:trickle',
    `a=fingerprint:sha-256 ${fingerprintHex}`,
    `a=setup:${packet.s}`,
    `a=mid:${packet.m || '0'}`,
    `a=sctp-port:${packet.sp || 5000}`,
    `a=max-message-size:${packet.mm || 262144}`,
    ...candidateLines,
  ];

  return lines.join('\r\n') + '\r\n';
}

function hashCode(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export async function encodeOfflineToken(packet: OfflineSignalPacket): Promise<string> {
  const json = JSON.stringify(packet);
  const utf8 = new TextEncoder().encode(json);
  const compressed = await deflateRaw(utf8);
  if (compressed && compressed.length < utf8.length) {
    return `VX1:${bytesToBase64Url(compressed)}`;
  }
  return `VX0:${bytesToBase64Url(utf8)}`;
}

export function extractOfflineTokenString(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^VX[01]:[A-Za-z0-9_-]{32,}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(/VX[01]:[A-Za-z0-9_-]{32,}/);
  return match ? match[0] : null;
}

export async function decodeOfflineToken(raw: string): Promise<OfflineSignalPacket | null> {
  const token = extractOfflineTokenString(raw);
  if (!token) return null;

  const prefix = token.slice(0, 4);
  const body = token.slice(4);
  try {
    const rawBytes = base64UrlToBytes(body);
    const jsonBytes = prefix === 'VX1:' ? await inflateRaw(rawBytes) : rawBytes;
    const jsonText = new TextDecoder().decode(jsonBytes);
    const parsed = JSON.parse(jsonText) as Partial<OfflineSignalPacket>;

    if (
      (parsed.k !== 'O' && parsed.k !== 'A') ||
      typeof parsed.d !== 'string' ||
      typeof parsed.u !== 'string' ||
      typeof parsed.p !== 'string' ||
      typeof parsed.f !== 'string' ||
      !Array.isArray(parsed.c)
    ) {
      return null;
    }

    const deviceType: DeviceType =
      parsed.t === 'mobile' || parsed.t === 'tablet' || parsed.t === 'desktop'
        ? parsed.t
        : 'mobile';

    return {
      k: parsed.k,
      d: parsed.d.slice(0, 64),
      n: (typeof parsed.n === 'string' ? parsed.n : 'Offline Device').slice(0, 48),
      t: deviceType,
      u: parsed.u,
      p: parsed.p,
      f: parsed.f,
      s: parsed.s === 'active' || parsed.s === 'passive' ? parsed.s : 'actpass',
      m: typeof parsed.m === 'string' && parsed.m ? parsed.m : '0',
      sp: typeof parsed.sp === 'number' && parsed.sp > 0 ? parsed.sp : 5000,
      mm: typeof parsed.mm === 'number' && parsed.mm > 0 ? parsed.mm : 262144,
      c: parsed.c.filter((item): item is string => typeof item === 'string').slice(0, 6),
    };
  } catch {
    return null;
  }
}
