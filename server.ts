import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {fileURLToPath} from 'url';
import {createServer as createViteServer} from 'vite';
import {WebSocket, WebSocketServer} from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = Math.max(5, Number(process.env.SESSION_TTL_MINUTES || 45)) * 60 * 1000;
const MAX_PEERS_PER_ROOM = 32;
const MAX_SIGNAL_PAYLOAD_BYTES = 128 * 1024;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

type DeviceType = 'mobile' | 'tablet' | 'desktop';
type DeviceRole = 'sender' | 'receiver' | 'peer';

interface RoomPeer {
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  role: DeviceRole;
  joinedAt: number;
  discoverable: boolean;
  networkGroup: string;
  ws: WebSocket;
}

interface RoomRecord {
  code: string;
  hostDeviceId: string;
  createdAt: number;
  expiresAt: number;
  peers: Map<string, RoomPeer>;
  emptyGraceTimer?: ReturnType<typeof setTimeout> | null;
}

interface ClientMeta {
  deviceId: string | null;
  roomCode: string | null;
  networkGroup: string;
  rateWindowStart: number;
  rateCount: number;
}

const rooms = new Map<string, RoomRecord>();
const clientMetaMap = new WeakMap<WebSocket, ClientMeta>();

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function isValidDeviceId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{6,64}$/.test(id);
}

function isValidRoomCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function getNetworkGroup(req: http.IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  const rawIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : '') ||
    req.socket.remoteAddress ||
    'unknown';
  return crypto.createHash('sha256').update(rawIp).digest('hex').slice(0, 16);
}

function sendJson(ws: WebSocket, data: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

function serializePeers(room: RoomRecord) {
  return Array.from(room.peers.values()).map((peer) => ({
    deviceId: peer.deviceId,
    deviceName: peer.deviceName,
    deviceType: peer.deviceType,
    role: peer.role,
    joinedAt: peer.joinedAt,
  }));
}

function broadcastRoomState(room: RoomRecord, excludeDeviceId?: string): void {
  const payload = {
    type: 'room_state',
    code: room.code,
    hostDeviceId: room.hostDeviceId,
    createdAt: room.createdAt,
    expiresAt: room.expiresAt,
    peers: serializePeers(room),
  };
  for (const peer of room.peers.values()) {
    if (excludeDeviceId && peer.deviceId === excludeDeviceId) continue;
    sendJson(peer.ws, payload);
  }
}

function removeClientFromRoom(ws: WebSocket, explicitLeave = false): void {
  const meta = clientMetaMap.get(ws);
  if (!meta || !meta.roomCode || !meta.deviceId) return;

  const room = rooms.get(meta.roomCode);
  const removedDeviceId = meta.deviceId;
  meta.roomCode = null;

  if (!room) return;
  const existingPeer = room.peers.get(removedDeviceId);
  if (!existingPeer || existingPeer.ws !== ws) return;

  room.peers.delete(removedDeviceId);

  if (room.peers.size === 0) {
    if (explicitLeave) {
      if (room.emptyGraceTimer) clearTimeout(room.emptyGraceTimer);
      rooms.delete(room.code);
    } else if (!room.emptyGraceTimer) {
      room.emptyGraceTimer = setTimeout(() => {
        const current = rooms.get(room.code);
        if (current && current.peers.size === 0) {
          rooms.delete(room.code);
        }
      }, 25_000);
      room.emptyGraceTimer.unref();
    }
    return;
  }

  if (room.hostDeviceId === removedDeviceId) {
    const nextHost = room.peers.values().next().value;
    if (nextHost) {
      room.hostDeviceId = nextHost.deviceId;
    }
  }

  for (const peer of room.peers.values()) {
    sendJson(peer.ws, {
      type: 'peer_left',
      code: room.code,
      deviceId: removedDeviceId,
      reason: explicitLeave ? 'left' : 'disconnect',
      hostDeviceId: room.hostDeviceId,
      peers: serializePeers(room),
    });
  }
}

function cleanupExpiredRooms(): void {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.expiresAt <= now) {
      for (const peer of room.peers.values()) {
        const meta = clientMetaMap.get(peer.ws);
        if (meta) meta.roomCode = null;
        sendJson(peer.ws, {
          type: 'room_expired',
          code,
          message: 'Pairing session expired. Generate a new code to reconnect.',
        });
      }
      rooms.delete(code);
    }
  }
}

function buildIceServers(): RTCIceServer[] {
  const stunEnv = process.env.STUN_URLS || 'stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302';
  const stunList = stunEnv
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);

  const iceServers: RTCIceServer[] = [
    {
      urls: stunList.length > 0 ? stunList : ['stun:stun.l.google.com:19302'],
    },
  ];

  const turnUrl = process.env.TURN_URL?.trim();
  const turnUsername = process.env.TURN_USERNAME?.trim();
  const turnCredential = process.env.TURN_CREDENTIAL?.trim();

  if (turnUrl && turnUsername && turnCredential) {
    iceServers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      username: turnUsername,
      credential: turnCredential,
    });
  }

  return iceServers;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('Permissions-Policy', 'accelerometer=*, gyroscope=*, camera=*');
    next();
  });
  app.use(express.json({limit: '64kb'}));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      activeRooms: rooms.size,
      timestamp: Date.now(),
    });
  });

  app.get('/api/ice-servers', (_req, res) => {
    const iceServers = buildIceServers();
    const hasTurnRelay = iceServers.some((server) => {
      const urls = Array.isArray(server.urls) ? server.urls : [server.urls];
      return urls.some((u) => u.startsWith('turn:') || u.startsWith('turns:'));
    });
    res.json({
      iceServers,
      hasTurnRelay,
    });
  });

  app.get('/api/session/check', (req, res) => {
    cleanupExpiredRooms();
    const rawCode = sanitizeString(req.query.code, 10).toUpperCase();
    if (!isValidRoomCode(rawCode)) {
      res.status(400).json({valid: false, error: 'Invalid pairing code format.'});
      return;
    }
    const room = rooms.get(rawCode);
    if (!room) {
      res.status(404).json({valid: false, error: 'Session not found or expired.'});
      return;
    }
    res.json({
      valid: true,
      code: room.code,
      peerCount: room.peers.size,
      expiresAt: room.expiresAt,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_SIGNAL_PAYLOAD_BYTES,
  });

  server.on('upgrade', (request, socket, head) => {
    try {
      const pathname = new URL(request.url || '/', 'http://localhost').pathname;
      if (pathname === '/ws' || pathname === '/ws/') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch {
      socket.destroy();
    }
  });

  const expiryInterval = setInterval(cleanupExpiredRooms, 30_000);
  expiryInterval.unref();

  wss.on('connection', (ws, req) => {
    clientMetaMap.set(ws, {
      deviceId: null,
      roomCode: null,
      networkGroup: getNetworkGroup(req),
      rateWindowStart: Date.now(),
      rateCount: 0,
    });

    ws.on('message', (raw) => {
      const meta = clientMetaMap.get(ws);
      if (!meta) return;

      const now = Date.now();
      if (now - meta.rateWindowStart > 5000) {
        meta.rateWindowStart = now;
        meta.rateCount = 0;
      }
      meta.rateCount += 1;
      if (meta.rateCount > 800) {
        sendJson(ws, {
          type: 'error',
          errorCode: 'RATE_LIMITED',
          message: 'Too many signaling messages. Please pause briefly.',
        });
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        sendJson(ws, {
          type: 'error',
          errorCode: 'INVALID_JSON',
          message: 'Malformed signaling message.',
        });
        return;
      }

      const type = sanitizeString(msg.type, 32);

      if (type === 'ping') {
        if (meta.roomCode) {
          const room = rooms.get(meta.roomCode);
          if (room) {
            room.expiresAt = Math.max(room.expiresAt, Date.now() + SESSION_TTL_MS);
          }
        }
        sendJson(ws, {type: 'pong'});
        return;
      }

      if (type === 'create_room') {
        cleanupExpiredRooms();
        const deviceId = sanitizeString(msg.deviceId, 64);
        const deviceName = sanitizeString(msg.deviceName, 48) || 'My Device';
        const deviceType = (['mobile', 'tablet', 'desktop'].includes(String(msg.deviceType))
          ? msg.deviceType
          : 'desktop') as DeviceType;
        const role = (['sender', 'receiver', 'peer'].includes(String(msg.role))
          ? msg.role
          : 'receiver') as DeviceRole;
        const discoverable = Boolean(msg.discoverable);

        if (!isValidDeviceId(deviceId)) {
          sendJson(ws, {type: 'error', errorCode: 'INVALID_DEVICE', message: 'Invalid device identifier.'});
          return;
        }

        removeClientFromRoom(ws, true);

        const code = generateRoomCode();
        const createdAt = Date.now();
        const expiresAt = createdAt + SESSION_TTL_MS;

        const room: RoomRecord = {
          code,
          hostDeviceId: deviceId,
          createdAt,
          expiresAt,
          peers: new Map(),
        };

        room.peers.set(deviceId, {
          deviceId,
          deviceName,
          deviceType,
          role,
          joinedAt: createdAt,
          discoverable,
          networkGroup: meta.networkGroup,
          ws,
        });

        rooms.set(code, room);
        meta.deviceId = deviceId;
        meta.roomCode = code;

        sendJson(ws, {
          type: 'room_created',
          code,
          hostDeviceId: room.hostDeviceId,
          createdAt,
          expiresAt,
          peers: serializePeers(room),
        });
        return;
      }

      if (type === 'join_room') {
        cleanupExpiredRooms();
        const code = sanitizeString(msg.code, 10).toUpperCase();
        const deviceId = sanitizeString(msg.deviceId, 64);
        const deviceName = sanitizeString(msg.deviceName, 48) || 'Connected Device';
        const deviceType = (['mobile', 'tablet', 'desktop'].includes(String(msg.deviceType))
          ? msg.deviceType
          : 'mobile') as DeviceType;
        const role = (['sender', 'receiver', 'peer'].includes(String(msg.role))
          ? msg.role
          : 'peer') as DeviceRole;
        const discoverable = Boolean(msg.discoverable);

        if (!isValidRoomCode(code)) {
          sendJson(ws, {type: 'error', errorCode: 'INVALID_CODE', message: 'Enter a valid 6-character pairing code.'});
          return;
        }
        if (!isValidDeviceId(deviceId)) {
          sendJson(ws, {type: 'error', errorCode: 'INVALID_DEVICE', message: 'Invalid device identifier.'});
          return;
        }

        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'error',
            errorCode: 'ROOM_NOT_FOUND',
            message: 'Session not found or QR code expired. Check the code and try again.',
          });
          return;
        }

        if (room.peers.size >= MAX_PEERS_PER_ROOM && !room.peers.has(deviceId)) {
          sendJson(ws, {
            type: 'error',
            errorCode: 'ROOM_FULL',
            message: `This pairing session has reached the maximum of ${MAX_PEERS_PER_ROOM} connected devices.`,
          });
          return;
        }

        if (meta.roomCode && meta.roomCode !== code) {
          removeClientFromRoom(ws, true);
        }

        if (room.emptyGraceTimer) {
          clearTimeout(room.emptyGraceTimer);
          room.emptyGraceTimer = null;
        }

        const joinedPeer: RoomPeer = {
          deviceId,
          deviceName,
          deviceType,
          role,
          joinedAt: Date.now(),
          discoverable,
          networkGroup: meta.networkGroup,
          ws,
        };

        room.peers.set(deviceId, joinedPeer);
        room.expiresAt = Math.max(room.expiresAt, Date.now() + SESSION_TTL_MS);
        meta.deviceId = deviceId;
        meta.roomCode = code;

        sendJson(ws, {
          type: 'room_joined',
          code: room.code,
          hostDeviceId: room.hostDeviceId,
          createdAt: room.createdAt,
          expiresAt: room.expiresAt,
          peers: serializePeers(room),
        });

        for (const peer of room.peers.values()) {
          if (peer.deviceId === deviceId) continue;
          sendJson(peer.ws, {
            type: 'peer_joined',
            code: room.code,
            hostDeviceId: room.hostDeviceId,
            peer: {
              deviceId: joinedPeer.deviceId,
              deviceName: joinedPeer.deviceName,
              deviceType: joinedPeer.deviceType,
              role: joinedPeer.role,
              joinedAt: joinedPeer.joinedAt,
            },
            peers: serializePeers(room),
          });
        }
        return;
      }

      if (type === 'update_device') {
        if (!meta.roomCode || !meta.deviceId) return;
        const room = rooms.get(meta.roomCode);
        if (!room) return;
        const peer = room.peers.get(meta.deviceId);
        if (!peer) return;

        if (typeof msg.deviceName === 'string') {
          const cleanName = sanitizeString(msg.deviceName, 48);
          if (cleanName) peer.deviceName = cleanName;
        }
        if (['sender', 'receiver', 'peer'].includes(String(msg.role))) {
          peer.role = msg.role as DeviceRole;
        }
        if (typeof msg.discoverable === 'boolean') {
          peer.discoverable = msg.discoverable;
        }
        broadcastRoomState(room);
        return;
      }

      if (type === 'leave_room') {
        removeClientFromRoom(ws, true);
        return;
      }

      if (type === 'list_nearby') {
        cleanupExpiredRooms();
        const requesterId = sanitizeString(msg.deviceId, 64);
        const nearby: Array<{
          code: string;
          deviceId: string;
          deviceName: string;
          deviceType: DeviceType;
          expiresAt: number;
        }> = [];
        for (const room of rooms.values()) {
          for (const peer of room.peers.values()) {
            if (
              peer.discoverable &&
              peer.role === 'receiver' &&
              peer.networkGroup === meta.networkGroup &&
              peer.deviceId !== requesterId
            ) {
              nearby.push({
                code: room.code,
                deviceId: peer.deviceId,
                deviceName: peer.deviceName,
                deviceType: peer.deviceType,
                expiresAt: room.expiresAt,
              });
            }
          }
        }
        sendJson(ws, {
          type: 'nearby_devices',
          devices: nearby.slice(0, 12),
        });
        return;
      }

      if (type === 'signal') {
        if (!meta.roomCode || !meta.deviceId) {
          sendJson(ws, {
            type: 'error',
            errorCode: 'NOT_IN_ROOM',
            message: 'Join a pairing session before sending WebRTC signals.',
          });
          return;
        }
        const room = rooms.get(meta.roomCode);
        if (!room) {
          sendJson(ws, {
            type: 'error',
            errorCode: 'ROOM_EXPIRED',
            message: 'Pairing session expired.',
          });
          return;
        }

        const targetDeviceId = sanitizeString(msg.targetDeviceId, 64);
        if (!isValidDeviceId(targetDeviceId)) return;

        const targetPeer = room.peers.get(targetDeviceId);
        if (!targetPeer) {
          sendJson(ws, {
            type: 'error',
            errorCode: 'PEER_NOT_FOUND',
            message: 'Target device is no longer in the session.',
          });
          return;
        }

        const payload = msg.payload as Record<string, unknown> | undefined;
        if (!payload || !['offer', 'answer', 'ice-candidate'].includes(String(payload.kind))) {
          return;
        }

        room.expiresAt = Math.max(room.expiresAt, Date.now() + SESSION_TTL_MS);

        sendJson(targetPeer.ws, {
          type: 'signal',
          fromDeviceId: meta.deviceId,
          payload,
        });
      }
    });

    ws.on('close', () => {
      removeClientFromRoom(ws);
    });

    ws.on('error', () => {
      removeClientFromRoom(ws);
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: {
          server,
          path: '/vite-hmr',
        },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VORTEXX DROP server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
