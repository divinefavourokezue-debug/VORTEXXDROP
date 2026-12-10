export type DeviceType = 'mobile' | 'tablet' | 'desktop';

export type AppView = 'home' | 'share' | 'receive' | 'history' | 'settings';

export type ConnectionPhase =
  | 'offline'
  | 'offline_p2p'
  | 'connecting_signaling'
  | 'idle'
  | 'waiting_for_peer'
  | 'pairing'
  | 'negotiating_webrtc'
  | 'connected'
  | 'relay_connected'
  | 'error';

export interface OfflinePairingState {
  stage:
    | 'idle'
    | 'generating_offer'
    | 'offer_ready'
    | 'generating_answer'
    | 'answer_ready'
    | 'finalizing'
    | 'error';
  tempPeerId?: string;
  offerToken?: string;
  answerToken?: string;
  remotePeer?: {
    deviceId: string;
    deviceName: string;
    deviceType: DeviceType;
  };
}

export interface PeerDevice {
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  role: 'sender' | 'receiver' | 'peer';
  joinedAt: number;
  webrtcState: RTCPeerConnectionState | 'new' | 'channel-open';
  usingRelay?: boolean;
  lastLatencyMs?: number;
  connectionMode?: 'online' | 'offline-direct';
}

export interface RoomSessionInfo {
  code: string;
  hostDeviceId: string;
  createdAt: number;
  expiresAt: number;
  peers: PeerDevice[];
}

export interface NearbyDevice {
  code: string;
  deviceId: string;
  deviceName: string;
  deviceType: DeviceType;
  expiresAt: number;
}

export interface QueuedFile {
  id: string;
  file: File;
  name: string;
  size: number;
  mimeType: string;
  category: FileCategory;
  previewUrl?: string;
  sha256?: string;
}

export type FileCategory =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'archive'
  | 'other';

export interface FileManifestItem {
  fileId: string;
  name: string;
  size: number;
  mimeType: string;
  category: FileCategory;
  sha256: string;
  totalChunks: number;
  chunkSize: number;
  thumbnailDataUrl?: string;
}

export interface TransferBatchOffer {
  transferId: string;
  senderDeviceId: string;
  senderDeviceName: string;
  senderDeviceType: DeviceType;
  files: FileManifestItem[];
  totalSize: number;
  triggeredBy: 'shake' | 'tap';
  createdAt: number;
}

export type TransferStatus =
  | 'awaiting_acceptance'
  | 'transferring'
  | 'paused'
  | 'verifying'
  | 'completed'
  | 'declined'
  | 'cancelled'
  | 'failed';

export interface BroadcastRecipientState {
  peerDeviceId: string;
  peerDeviceName: string;
  peerDeviceType: DeviceType;
  status: TransferStatus;
  bytesTransferred: number;
  totalBytes: number;
  errorMessage?: string;
}

export interface ActiveTransferState {
  transferId: string;
  direction: 'sending' | 'receiving';
  peerDeviceId: string;
  peerDeviceName: string;
  files: FileManifestItem[];
  currentFileIndex: number;
  bytesTransferred: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  status: TransferStatus;
  triggeredBy: 'shake' | 'tap';
  errorMessage?: string;
  verifiedChecksums: Record<string, boolean>;
  receivedBlobs: Record<string, { blob: Blob; name: string; mimeType: string; size: number; sha256: string }>;
  recipients?: BroadcastRecipientState[];
}

export interface ReceivedSessionFile {
  id: string;
  transferId: string;
  peerDeviceName: string;
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  blob: Blob;
  receivedAt: number;
}

export interface TransferHistoryRecord {
  id: string;
  transferId: string;
  direction: 'sent' | 'received';
  fileName: string;
  fileType: string;
  category: FileCategory;
  fileSize: number;
  fileCount: number;
  peerDeviceName: string;
  peerDeviceType: DeviceType;
  status: 'completed' | 'failed' | 'cancelled' | 'declined';
  verified: boolean;
  timestamp: number;
  errorReason?: string;
}

export interface VortexxSettings {
  deviceName: string;
  shakeEnabled: boolean;
  shakeSensitivity: 'low' | 'medium' | 'high';
  soundEffects: boolean;
  animationsEnabled: boolean;
  reducedMotionOverride: boolean;
  autoDiscovery: boolean;
  requireAcceptance: boolean;
  preferRelayFallback: boolean;
  themeAccent: 'electric-blue' | 'cyan-pulse' | 'deep-indigo';
  maxFileSizeMB: number;
}

export interface VortexxErrorState {
  code:
    | 'CAMERA_DENIED'
    | 'MOTION_DENIED'
    | 'NO_INTERNET'
    | 'DEVICE_NOT_FOUND'
    | 'CONNECTION_INTERRUPTED'
    | 'TRANSFER_REJECTED'
    | 'FILE_TOO_LARGE'
    | 'UNSUPPORTED_FILE'
    | 'TRANSFER_FAILED'
    | 'QR_EXPIRED'
    | 'CHECKSUM_MISMATCH'
    | 'WEBRTC_UNSUPPORTED';
  title: string;
  message: string;
  recoveryActionLabel?: string;
}

export interface SignalingOutgoingMessage {
  type:
    | 'create_room'
    | 'join_room'
    | 'leave_room'
    | 'update_device'
    | 'signal'
    | 'ping'
    | 'list_nearby';
  code?: string;
  deviceId?: string;
  deviceName?: string;
  deviceType?: DeviceType;
  role?: 'sender' | 'receiver' | 'peer';
  discoverable?: boolean;
  targetDeviceId?: string;
  payload?: {
    kind: 'offer' | 'answer' | 'ice-candidate';
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  };
}

export interface SignalingIncomingMessage {
  type:
    | 'room_created'
    | 'room_joined'
    | 'room_state'
    | 'peer_joined'
    | 'peer_left'
    | 'signal'
    | 'nearby_devices'
    | 'room_expired'
    | 'error'
    | 'pong';
  code?: string;
  hostDeviceId?: string;
  createdAt?: number;
  expiresAt?: number;
  peers?: Array<{
    deviceId: string;
    deviceName: string;
    deviceType: DeviceType;
    role: 'sender' | 'receiver' | 'peer';
    joinedAt: number;
  }>;
  peer?: {
    deviceId: string;
    deviceName: string;
    deviceType: DeviceType;
    role: 'sender' | 'receiver' | 'peer';
    joinedAt: number;
  };
  fromDeviceId?: string;
  payload?: {
    kind: 'offer' | 'answer' | 'ice-candidate';
    sdp?: RTCSessionDescriptionInit;
    candidate?: RTCIceCandidateInit;
  };
  devices?: NearbyDevice[];
  reason?: 'left' | 'disconnect';
  errorCode?: string;
  message?: string;
}
