# VORTEXX DROP

**Move anything. Anywhere. Instantly.**

VORTEXX DROP is a browser-based, cross-device peer-to-peer file-sharing platform inspired by Apple AirDrop. Devices pair via QR code or a temporary 6-character connection code and transfer files directly over encrypted WebRTC DataChannels with SHA-256 integrity verification and smartphone shake-to-send motion detection.

## Architecture

- **Frontend (`src/`)**: React 19, TypeScript, Tailwind CSS, Motion (`motion/react`), `qrcode.react`, `jsqr`, and `vite-plugin-pwa`.
- **Signaling Server (`server.ts`)**: Express + WebSocket (`ws`) server managing temporary pairing rooms, session expiration (`SESSION_TTL_MINUTES`), opt-in network-local discovery, and targeted WebRTC SDP/ICE signaling. File contents never pass through or get stored on the signaling server.
- **Peer-to-Peer Transfer Engine (`src/services/fileTransferEngine.ts`)**:
  - Reliable ordered `RTCDataChannel` transfers with 64 KB binary chunks.
  - Sender-side `file.slice()` streaming and `bufferedAmount` backpressure control (`bufferedAmountLowThreshold` = 256 KB, high-water mark = 1 MB).
  - Incremental SHA-256 checksum computation on both sender and receiver (`IncrementalSha256`), ensuring sender never marks a transfer complete until the receiver confirms byte-for-byte integrity.
  - Explicit recipient consent (`ACCEPT TRANSFER` / `DECLINE TRANSFER`), pause/resume, and cancel support.
- **Motion Detection (`src/services/motionService.ts`)**: Uses the `DeviceMotionEvent` API with gravity filtering, configurable sensitivity thresholds, and debounce cooldowns.

## Environment Variables

Configure optional server environment variables (see `.env.example`):

| Variable | Description | Default |
| --- | --- | --- |
| `PORT` | HTTP and WebSocket port | `3000` |
| `STUN_URLS` | Comma-separated STUN server URLs | `stun:stun.l.google.com:19302,stun:stun1.l.google.com:19302` |
| `TURN_URL` | Optional TURN/TURNS relay URL(s) for restrictive NATs | Empty |
| `TURN_USERNAME` | TURN credential username | Empty |
| `TURN_CREDENTIAL` | TURN credential password | Empty |
| `SESSION_TTL_MINUTES` | Temporary pairing code expiration window | `45` |

> **Security Note**: TURN credentials are kept strictly on the server and served dynamically via `/api/ice-servers` rather than hardcoded in client bundles.

## Local Development & Production

```bash
# Install dependencies
npm install

# Run full-stack development server (Express + WebSockets + Vite middleware on port 3000)
npm run dev

# Type-check
npm run lint

# Build frontend production bundle
npm run build

# Start production server
NODE_ENV=production npm start
```

## Browser Capabilities & Limitations

1. **HTTPS Requirement**: Camera QR scanning (`getUserMedia`), `DeviceMotionEvent`, WebCrypto (`crypto.subtle`), and PWA installation require HTTPS (or `localhost` during local development).
2. **iOS Safari Shake-to-Send**: iOS 13+ requires an explicit tap (`Enable Shake Sensor` button) to grant `DeviceMotionEvent.requestPermission()`.
3. **Cross-Network NAT Traversal**: Direct WebRTC peer connections work across most Wi-Fi and cellular networks using STUN, but restrictive corporate firewalls or symmetric NATs require configuring a TURN relay (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`).
4. **Large File Memory Limits**: Browser-based Blob assembly stores received chunks in browser memory until downloaded. Use the `Maximum single-file guard` in Settings to prevent out-of-memory errors on lower-RAM mobile devices.
