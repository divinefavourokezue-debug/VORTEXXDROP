import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileTransferEngine } from '../services/fileTransferEngine';
import { SignalingService } from '../services/signalingService';
import {
  appendHistoryRecord,
  clearHistoryStorage,
  loadHistory,
  loadSettings,
  saveSettings,
} from '../services/storage';
import { decodeOfflineToken } from '../services/offlineSignaling';
import { WebRTCService } from '../services/webrtcService';
import {
  ActiveTransferState,
  AppView,
  ConnectionPhase,
  NearbyDevice,
  OfflinePairingState,
  PeerDevice,
  QueuedFile,
  ReceivedSessionFile,
  RoomSessionInfo,
  SignalingIncomingMessage,
  TransferBatchOffer,
  TransferHistoryRecord,
  VortexxErrorState,
  VortexxSettings,
} from '../types/vortexx';
import { classifyFile, detectDeviceType, getOrCreateDeviceId, sanitizeFilename } from '../utils/device';
import { soundEngine } from '../utils/sound';
import { useOnlineStatus } from './usePWAInstall';

export function useVortexxController() {
  const isOnline = useOnlineStatus();
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const deviceType = useMemo(() => detectDeviceType(), []);

  const [activeView, setActiveView] = useState<AppView>('home');
  const [settings, setSettings] = useState<VortexxSettings>(() => loadSettings());
  const [history, setHistory] = useState<TransferHistoryRecord[]>(() => loadHistory());
  const [signalingStatus, setSignalingStatus] = useState<'connecting' | 'open' | 'closed' | 'error'>('connecting');

  const [room, setRoom] = useState<RoomSessionInfo | null>(null);
  const [peers, setPeers] = useState<PeerDevice[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [nearbyDevices, setNearbyDevices] = useState<NearbyDevice[]>([]);
  const [turnConfigured, setTurnConfigured] = useState(false);

  const [queuedFiles, setQueuedFiles] = useState<QueuedFile[]>([]);
  const [incomingOffer, setIncomingOffer] = useState<TransferBatchOffer | null>(null);
  const [activeOutgoing, setActiveOutgoing] = useState<ActiveTransferState | null>(null);
  const [activeIncoming, setActiveIncoming] = useState<ActiveTransferState | null>(null);
  const [sessionDownloads, setSessionDownloads] = useState<ReceivedSessionFile[]>([]);
  const [lastCompletedTransfer, setLastCompletedTransfer] = useState<ActiveTransferState | null>(null);
  const [errorState, setErrorState] = useState<VortexxErrorState | null>(null);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [serverUnreachable, setServerUnreachable] = useState(false);
  const [launchPulseActive, setLaunchPulseActive] = useState(false);
  const [offlinePairing, setOfflinePairing] = useState<OfflinePairingState>({ stage: 'idle' });

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const roomRef = useRef(room);
  roomRef.current = room;
  const peersRef = useRef(peers);
  peersRef.current = peers;
  const offlinePairingRef = useRef(offlinePairing);
  offlinePairingRef.current = offlinePairing;

  const signalingRef = useRef<SignalingService | null>(null);
  const webrtcRef = useRef<WebRTCService | null>(null);
  const transferEngineRef = useRef<FileTransferEngine | null>(null);

  const recordTransferHistory = useCallback((state: ActiveTransferState) => {
    const firstFile = state.files[0];
    if (!firstFile) return;

    const fileLabel =
      state.files.length > 1
        ? `${firstFile.name} (+${state.files.length - 1} more)`
        : firstFile.name;

    if (state.recipients && state.recipients.length > 0) {
      let latest: TransferHistoryRecord[] | null = null;
      for (const rec of state.recipients) {
        const mappedStatus: TransferHistoryRecord['status'] =
          rec.status === 'completed'
            ? 'completed'
            : rec.status === 'cancelled'
              ? 'cancelled'
              : rec.status === 'declined'
                ? 'declined'
                : 'failed';
        latest = appendHistoryRecord({
          id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          transferId: `${state.transferId}_${rec.peerDeviceId}`,
          direction: 'sent',
          fileName: fileLabel,
          fileType: firstFile.mimeType || 'application/octet-stream',
          category: firstFile.category,
          fileSize: rec.totalBytes,
          fileCount: state.files.length,
          peerDeviceName: rec.peerDeviceName,
          peerDeviceType: rec.peerDeviceType,
          status: mappedStatus,
          verified: rec.status === 'completed',
          timestamp: Date.now(),
          errorReason: rec.errorMessage,
        });
      }
      if (latest) setHistory(latest);
      return;
    }

    const peerObj = peersRef.current.find((p) => p.deviceId === state.peerDeviceId);
    const mappedStatus: TransferHistoryRecord['status'] =
      state.status === 'completed'
        ? 'completed'
        : state.status === 'cancelled'
          ? 'cancelled'
          : state.status === 'declined'
            ? 'declined'
            : 'failed';

    const record: TransferHistoryRecord = {
      id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      transferId: state.transferId,
      direction: state.direction === 'sending' ? 'sent' : 'received',
      fileName: fileLabel,
      fileType: firstFile.mimeType || 'application/octet-stream',
      category: firstFile.category,
      fileSize: state.totalBytes,
      fileCount: state.files.length,
      peerDeviceName: state.peerDeviceName,
      peerDeviceType: peerObj?.deviceType || 'desktop',
      status: mappedStatus,
      verified: state.status === 'completed',
      timestamp: Date.now(),
      errorReason: state.errorMessage,
    };
    setHistory(appendHistoryRecord(record));
  }, []);

  useEffect(() => {
    const signaling = new SignalingService();
    signalingRef.current = signaling;

    const engine = new FileTransferEngine(
      {
        deviceId,
        deviceName: settingsRef.current.deviceName,
        deviceType,
      },
      {
        onIncomingOffer: (offer) => {
          setIncomingOffer(offer);
          soundEngine.playIncoming(settingsRef.current.soundEffects);
          if (!settingsRef.current.requireAcceptance) {
            engine.acceptIncomingOffer(offer.transferId);
            setIncomingOffer(null);
          }
        },
        onTransferUpdate: (state) => {
          if (state.direction === 'sending') {
            setActiveOutgoing(state);
          } else {
            setActiveIncoming(state);
          }
        },
        onTransferFinished: (state) => {
          if (state.direction === 'sending') {
            setActiveOutgoing(state);
          } else {
            setActiveIncoming(state);
            if (state.status === 'completed') {
              const items = Object.values(state.receivedBlobs);
              if (items.length > 0) {
                const now = Date.now();
                const mapped: ReceivedSessionFile[] = items.map((item, idx) => ({
                  id: `${state.transferId}_${idx}_${now}`,
                  transferId: state.transferId,
                  peerDeviceName: state.peerDeviceName,
                  name: item.name,
                  size: item.size,
                  mimeType: item.mimeType,
                  sha256: item.sha256,
                  blob: item.blob,
                  receivedAt: now,
                }));
                setSessionDownloads((prev) => [...mapped, ...prev].slice(0, 20));
              }
            }
          }
          recordTransferHistory(state);

          if (state.status === 'completed') {
            setLastCompletedTransfer(state);
            soundEngine.playSuccess(settingsRef.current.soundEffects);
            if (state.direction === 'sending') {
              setLaunchPulseActive(false);
            }
          } else {
            if (state.direction === 'sending') {
              setLaunchPulseActive(false);
            }
            if (state.status === 'declined') {
              soundEngine.playError(settingsRef.current.soundEffects);
              setErrorState({
                code: 'TRANSFER_REJECTED',
                title: 'Transfer declined',
                message: `${state.peerDeviceName} declined the incoming file request.`,
                recoveryActionLabel: 'Dismiss',
              });
            } else if (state.status === 'failed') {
              soundEngine.playError(settingsRef.current.soundEffects);
              setErrorState({
                code: state.errorMessage?.toLowerCase().includes('checksum') ? 'CHECKSUM_MISMATCH' : 'TRANSFER_FAILED',
                title: 'Transfer interrupted',
                message: state.errorMessage || 'The peer-to-peer transfer could not be completed.',
                recoveryActionLabel: 'Try again',
              });
            }
          }
        },
      }
    );

    const webrtc = new WebRTCService(deviceId, signaling, {
      onStateChange: (peerId, state, usingRelay) => {
        setPeers((prev) =>
          prev.map((p) =>
            p.deviceId === peerId
              ? { ...p, webrtcState: state, usingRelay: usingRelay ?? p.usingRelay }
              : p
          )
        );
        if (state === 'channel-open') {
          soundEngine.playConnected(settingsRef.current.soundEffects);
          if (
            offlinePairingRef.current.stage === 'answer_ready' &&
            offlinePairingRef.current.remotePeer?.deviceId === peerId
          ) {
            setOfflinePairing({ stage: 'idle' });
          }
        }
        if (state === 'failed' || state === 'closed') {
          engine.handlePeerDisconnected(peerId);
        }
      },
      onDataChannelReady: () => {
        // Channel open handled by onStateChange
      },
      onBinaryMessage: (peerId, data) => {
        engine.handleBinaryMessage(peerId, data);
      },
      onControlMessage: (peerId, msg) => {
        engine.handleControlMessage(peerId, msg);
      },
      onPeerError: (_peerId, message) => {
        setErrorState({
          code: 'CONNECTION_INTERRUPTED',
          title: 'Peer connection issue',
          message,
          recoveryActionLabel: 'Reconnect',
        });
      },
    });

    engine.bindChannelLookup((peerId) => webrtc.getDataChannel(peerId));
    webrtcRef.current = webrtc;
    transferEngineRef.current = engine;

    webrtc.loadIceServers().then(({ hasTurnRelay }) => {
      setTurnConfigured(hasTurnRelay);
    });

    const unsubStatus = signaling.onStatus((status) => {
      setSignalingStatus(status);
      if (status === 'open') {
        setServerUnreachable(false);
        if (roomRef.current) {
          signaling.send({
            type: 'join_room',
            code: roomRef.current.code,
            deviceId,
            deviceName: settingsRef.current.deviceName,
            deviceType,
            role: roomRef.current.hostDeviceId === deviceId ? 'receiver' : 'peer',
            discoverable: settingsRef.current.autoDiscovery,
          });
        }
      }
    });

    const syncPeersFromServer = (
      serverPeers: Array<{
        deviceId: string;
        deviceName: string;
        deviceType: 'mobile' | 'tablet' | 'desktop';
        role: 'sender' | 'receiver' | 'peer';
        joinedAt: number;
      }>
    ) => {
      const others = serverPeers.filter((p) => p.deviceId !== deviceId);
      setPeers((prev) => {
        const prevMap = new Map(prev.map((p) => [p.deviceId, p]));
        const offlinePeers = prev.filter((p) => p.connectionMode === 'offline-direct');
        const onlinePeers: PeerDevice[] = others.map((sp) => {
          const existing = prevMap.get(sp.deviceId);
          return {
            ...sp,
            webrtcState: existing?.webrtcState || 'new',
            usingRelay: existing?.usingRelay,
            connectionMode: 'online',
          };
        });
        const onlineIds = new Set(onlinePeers.map((p) => p.deviceId));
        return [...onlinePeers, ...offlinePeers.filter((p) => !onlineIds.has(p.deviceId))];
      });

      setSelectedPeerId((current) => {
        if (others.length >= 2) {
          if (current && current !== '__ALL__' && others.some((p) => p.deviceId === current)) {
            return current;
          }
          return '__ALL__';
        }
        if (current && current !== '__ALL__' && others.some((p) => p.deviceId === current)) {
          return current;
        }
        return others[0]?.deviceId ?? null;
      });

      // Deterministic initiator rule: lower deviceId initiates the offer
      for (const remote of others) {
        const shouldInitiate = deviceId < remote.deviceId;
        if (shouldInitiate) {
          webrtc.connectToPeer(remote.deviceId, true);
        }
      }
    };

    const unsubMsg = signaling.onMessage((msg: SignalingIncomingMessage) => {
      if (msg.type === 'room_created' || msg.type === 'room_joined' || msg.type === 'room_state') {
        setPairingLoading(false);
        if (msg.code && msg.hostDeviceId && msg.createdAt && msg.expiresAt) {
          setRoom({
            code: msg.code,
            hostDeviceId: msg.hostDeviceId,
            createdAt: msg.createdAt,
            expiresAt: msg.expiresAt,
            peers: [],
          });
        }
        if (msg.peers) {
          syncPeersFromServer(msg.peers);
        }
      } else if (msg.type === 'peer_joined') {
        if (msg.peers) {
          syncPeersFromServer(msg.peers);
        }
      } else if (msg.type === 'peer_left') {
        if (msg.peers) {
          const activeIds = new Set(msg.peers.map((p) => p.deviceId));
          const isExplicitLeave = msg.reason === 'left';
          const preservedOpenPeers: typeof msg.peers = [];
          for (const existingPeer of peersRef.current) {
            if (existingPeer.connectionMode !== 'offline-direct' && !activeIds.has(existingPeer.deviceId)) {
              const dc = webrtc.getDataChannel(existingPeer.deviceId);
              if (!isExplicitLeave && dc && dc.readyState === 'open') {
                preservedOpenPeers.push({
                  deviceId: existingPeer.deviceId,
                  deviceName: existingPeer.deviceName,
                  deviceType: existingPeer.deviceType,
                  role: existingPeer.role,
                  joinedAt: existingPeer.joinedAt,
                });
              } else {
                webrtc.closePeer(existingPeer.deviceId);
                engine.handlePeerDisconnected(existingPeer.deviceId);
              }
            }
          }
          syncPeersFromServer([...msg.peers, ...preservedOpenPeers]);
        }
      } else if (msg.type === 'signal' && msg.fromDeviceId && msg.payload) {
        webrtc.handleSignal(msg.fromDeviceId, msg.payload);
      } else if (msg.type === 'nearby_devices' && msg.devices) {
        setNearbyDevices(msg.devices);
      } else if (msg.type === 'room_expired') {
        webrtc.closeAll();
        setRoom(null);
        setPeers([]);
        setSelectedPeerId(null);
        setErrorState({
          code: 'QR_EXPIRED',
          title: 'Session expired',
          message: msg.message || 'Your temporary pairing code has expired. Start a new session to continue.',
          recoveryActionLabel: 'New session',
        });
      } else if (msg.type === 'error') {
        setPairingLoading(false);
        const code = msg.errorCode;
        setErrorState({
          code: code === 'ROOM_NOT_FOUND' ? 'DEVICE_NOT_FOUND' : 'CONNECTION_INTERRUPTED',
          title: code === 'ROOM_NOT_FOUND' ? 'Device not found' : 'Connection error',
          message: msg.message || 'Unable to complete pairing.',
          recoveryActionLabel: 'Dismiss',
        });
      }
    });

    signaling.connect();

    // Check URL ?pair=XXXXXX deep link (e.g., scanned via native phone camera)
    const params = new URLSearchParams(window.location.search);
    const pairParam = params.get('pair')?.trim().toUpperCase();
    if (pairParam && /^[A-Z0-9]{6}$/.test(pairParam)) {
      window.history.replaceState({}, '', window.location.pathname);
      setPairingLoading(true);
      setActiveView('share');
      signaling.send({
        type: 'join_room',
        code: pairParam,
        deviceId,
        deviceName: settingsRef.current.deviceName,
        deviceType,
        role: 'sender',
        discoverable: settingsRef.current.autoDiscovery,
      });
    }

    return () => {
      unsubStatus();
      unsubMsg();
      webrtc.closeAll();
      signaling.disconnect();
    };
  }, [deviceId, deviceType, recordTransferHistory]);

  // Periodically poll nearby receivers when autoDiscovery is enabled and not in an active room
  useEffect(() => {
    if (!settings.autoDiscovery || signalingStatus !== 'open') return;
    const poll = () => {
      signalingRef.current?.send({
        type: 'list_nearby',
        deviceId,
      });
    };
    poll();
    const timer = window.setInterval(poll, 7000);
    return () => window.clearInterval(timer);
  }, [settings.autoDiscovery, signalingStatus, deviceId]);

  const startReceiveSession = useCallback(() => {
    setErrorState(null);
    setServerUnreachable(false);
    setPairingLoading(true);
    for (const p of peersRef.current) {
      if (p.connectionMode !== 'offline-direct') {
        webrtcRef.current?.closePeer(p.deviceId);
      }
    }
    setPeers((prev) => prev.filter((p) => p.connectionMode === 'offline-direct'));
    setSelectedPeerId(null);
    setOfflinePairing({ stage: 'idle' });
    // Wake sleeping cloud servers (e.g. Render free tier) and detect static-only hosting immediately
    void fetch('/api/health', { cache: 'no-store' })
      .then((res) => {
        const ct = res.headers.get('content-type') || '';
        const isStaticOrigin =
          res.status === 404 || (res.ok && !ct.includes('application/json'));
        if (isStaticOrigin && !roomRef.current) {
          setServerUnreachable(true);
          setPairingLoading(false);
        }
      })
      .catch(() => null);
    if (!signalingRef.current?.isOpen()) {
      signalingRef.current?.reconnectNow();
    }
    signalingRef.current?.send({
      type: 'create_room',
      deviceId,
      deviceName: settings.deviceName,
      deviceType,
      role: 'receiver',
      discoverable: settings.autoDiscovery,
    });
  }, [deviceId, settings.deviceName, settings.autoDiscovery, deviceType]);

  // Watchdog: never leave Receive QR stuck on "Generating session..." forever
  useEffect(() => {
    if (!pairingLoading || room) return;

    let cancelled = false;
    const retryTimer = window.setTimeout(async () => {
      if (cancelled || roomRef.current) return;
      try {
        const ac = new AbortController();
        const abortId = window.setTimeout(() => ac.abort(), 3500);
        const res = await fetch('/api/health', { cache: 'no-store', signal: ac.signal });
        window.clearTimeout(abortId);
        const contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          throw new Error('Backend signaling unavailable');
        }
        // Backend is alive (e.g. just finished waking up on Render) — ensure WS is open and retry room creation
        if (!signalingRef.current?.isOpen()) {
          signalingRef.current?.reconnectNow();
        }
        signalingRef.current?.send({
          type: 'create_room',
          deviceId,
          deviceName: settingsRef.current.deviceName,
          deviceType,
          role: 'receiver',
          discoverable: settingsRef.current.autoDiscovery,
        });
      } catch {
        if (!cancelled && !roomRef.current) {
          setServerUnreachable(true);
          setPairingLoading(false);
        }
      }
    }, 4500);

    const giveUpTimer = window.setTimeout(() => {
      if (!cancelled && !roomRef.current) {
        setPairingLoading(false);
      }
    }, 11_000);

    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      window.clearTimeout(giveUpTimer);
    };
  }, [pairingLoading, room, deviceId, deviceType]);

  const startOfflineOffer = useCallback(async () => {
    if (!webrtcRef.current) return;
    if (offlinePairingRef.current.tempPeerId) {
      webrtcRef.current.closePeer(offlinePairingRef.current.tempPeerId);
    }
    setErrorState(null);
    setOfflinePairing({ stage: 'generating_offer' });
    try {
      const { tempPeerId, token } = await webrtcRef.current.createOfflineOffer({
        deviceName: settingsRef.current.deviceName,
        deviceType,
      });
      setOfflinePairing({
        stage: 'offer_ready',
        tempPeerId,
        offerToken: token,
      });
    } catch (err) {
      setOfflinePairing({ stage: 'error' });
      setErrorState({
        code: 'CONNECTION_INTERRUPTED',
        title: 'Could not start offline pairing',
        message: err instanceof Error ? err.message : 'Unable to generate offline pairing QR.',
      });
    }
  }, [deviceType]);

  const addOrUpdateOfflinePeer = useCallback(
    (remote: { deviceId: string; deviceName: string; deviceType: 'mobile' | 'tablet' | 'desktop' }) => {
      setPeers((prev) => {
        const filtered = prev.filter((p) => p.deviceId !== remote.deviceId);
        const next: PeerDevice[] = [
          ...filtered,
          {
            deviceId: remote.deviceId,
            deviceName: remote.deviceName,
            deviceType: remote.deviceType,
            role: 'peer',
            joinedAt: Date.now(),
            webrtcState: 'connecting',
            connectionMode: 'offline-direct',
          },
        ];
        setSelectedPeerId((curr) => {
          if (next.length >= 2) {
            return curr && curr !== '__ALL__' ? curr : '__ALL__';
          }
          return remote.deviceId;
        });
        return next;
      });
    },
    []
  );

  const handleOfflineToken = useCallback(
    async (rawToken: string, targetView?: AppView) => {
      if (!webrtcRef.current) return;
      const packet = await decodeOfflineToken(rawToken);
      if (!packet) {
        setErrorState({
          code: 'DEVICE_NOT_FOUND',
          title: 'Invalid offline pairing code',
          message: 'Scan the Offline Pairing QR code or paste the full VX1:... code from the other device.',
        });
        return;
      }

      setErrorState(null);
      if (packet.k === 'O') {
        setOfflinePairing({ stage: 'generating_answer' });
        try {
          const { remotePeer, answerToken } =
            await webrtcRef.current.acceptOfflineOfferAndCreateAnswer(rawToken, {
              deviceName: settingsRef.current.deviceName,
              deviceType,
            });
          addOrUpdateOfflinePeer(remotePeer);
          setOfflinePairing({
            stage: 'answer_ready',
            answerToken,
            remotePeer,
          });
          if (targetView) {
            setActiveView(targetView);
          }
        } catch (err) {
          setOfflinePairing({ stage: 'idle' });
          setErrorState({
            code: 'CONNECTION_INTERRUPTED',
            title: 'Offline pairing failed',
            message: err instanceof Error ? err.message : 'Could not accept offline Offer.',
          });
        }
        return;
      }

      // Packet is an Answer ('A')
      const tempPeerId = offlinePairingRef.current.tempPeerId;
      if (!tempPeerId) {
        setErrorState({
          code: 'DEVICE_NOT_FOUND',
          title: 'No pending Offline Offer',
          message: 'Generate a Step 1 Offline Offer QR first before scanning the Step 2 Answer QR.',
        });
        return;
      }

      setOfflinePairing((prev) => ({ ...prev, stage: 'finalizing' }));
      try {
        const { remotePeer } = await webrtcRef.current.finalizeOfflineAnswer(tempPeerId, rawToken);
        addOrUpdateOfflinePeer(remotePeer);
        setOfflinePairing({ stage: 'idle' });
      } catch (err) {
        setOfflinePairing((prev) => ({ ...prev, stage: 'offer_ready' }));
        setErrorState({
          code: 'CONNECTION_INTERRUPTED',
          title: 'Could not complete offline handshake',
          message: err instanceof Error ? err.message : 'Invalid offline Answer QR.',
        });
      }
    },
    [deviceType, addOrUpdateOfflinePeer]
  );

  const resetOfflinePairing = useCallback(() => {
    if (offlinePairingRef.current.tempPeerId) {
      webrtcRef.current?.closePeer(offlinePairingRef.current.tempPeerId);
    }
    setOfflinePairing({ stage: 'idle' });
  }, []);

  const joinSessionByCode = useCallback(
    (rawCode: string, targetViewAfterJoin?: AppView) => {
      const cleaned = rawCode.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(cleaned)) {
        setErrorState({
          code: 'DEVICE_NOT_FOUND',
          title: 'Invalid pairing code',
          message: 'Enter the 6-character code displayed on the receiving device.',
        });
        return;
      }
      setErrorState(null);
      if (roomRef.current?.code === cleaned) {
        if (targetViewAfterJoin) {
          setActiveView(targetViewAfterJoin);
        }
        return;
      }
      setPairingLoading(true);
      for (const p of peersRef.current) {
        if (p.connectionMode !== 'offline-direct') {
          webrtcRef.current?.closePeer(p.deviceId);
        }
      }
      setPeers((prev) => prev.filter((p) => p.connectionMode === 'offline-direct'));
      setSelectedPeerId(null);
      setOfflinePairing({ stage: 'idle' });
      signalingRef.current?.send({
        type: 'join_room',
        code: cleaned,
        deviceId,
        deviceName: settings.deviceName,
        deviceType,
        role: 'sender',
        discoverable: settings.autoDiscovery,
      });
      if (targetViewAfterJoin) {
        setActiveView(targetViewAfterJoin);
      }
    },
    [deviceId, settings.deviceName, settings.autoDiscovery, deviceType]
  );

  const leaveSession = useCallback(() => {
    webrtcRef.current?.closeAll();
    signalingRef.current?.send({ type: 'leave_room' });
    setRoom(null);
    setPeers([]);
    setSelectedPeerId(null);
    setActiveOutgoing(null);
    setActiveIncoming(null);
    setIncomingOffer(null);
    setOfflinePairing({ stage: 'idle' });
  }, []);

  const reconnectPeer = useCallback((peerId: string) => {
    webrtcRef.current?.closePeer(peerId);
    webrtcRef.current?.connectToPeer(peerId, true);
  }, []);

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const maxBytes = settings.maxFileSizeMB * 1024 * 1024;
      const incoming = Array.from(fileList);
      const valid: QueuedFile[] = [];

      for (const f of incoming) {
        if (f.size > maxBytes) {
          setErrorState({
            code: 'FILE_TOO_LARGE',
            title: 'File exceeds limit',
            message: `${f.name} exceeds your configured ${settings.maxFileSizeMB} MB limit. You can adjust this limit in Settings.`,
          });
          continue;
        }
        const category = classifyFile(f);
        const previewUrl = category === 'image' ? URL.createObjectURL(f) : undefined;
        valid.push({
          id: `file_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          file: f,
          name: sanitizeFilename(f.name),
          size: f.size,
          mimeType: f.type || 'application/octet-stream',
          category,
          previewUrl,
        });
      }

      if (valid.length > 0) {
        setQueuedFiles((prev) => [...prev, ...valid]);
      }
    },
    [settings.maxFileSizeMB]
  );

  const removeQueuedFile = useCallback((fileId: string) => {
    setQueuedFiles((prev) => {
      const target = prev.find((f) => f.id === fileId);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((f) => f.id !== fileId);
    });
  }, []);

  const clearQueuedFiles = useCallback(() => {
    setQueuedFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
  }, []);

  const sendQueuedFiles = useCallback(
    async (triggeredBy: 'shake' | 'tap') => {
      if (queuedFiles.length === 0) return;
      if (peers.length === 0) {
        setErrorState({
          code: 'DEVICE_NOT_FOUND',
          title: 'No receiving device connected',
          message: 'Pair with one or more receiving devices via QR code or pairing code before sending.',
        });
        return;
      }

      const broadcastAll = selectedPeerId === '__ALL__' || (peers.length > 1 && !selectedPeerId);
      const selectedList = broadcastAll
        ? peers
        : [peers.find((p) => p.deviceId === selectedPeerId) || peers[0]];

      const targets = selectedList
        .map((peer) => {
          const dc = webrtcRef.current?.getDataChannel(peer.deviceId);
          if (!dc || dc.readyState !== 'open') return null;
          return {
            peerId: peer.deviceId,
            peerName: peer.deviceName,
            peerType: peer.deviceType,
            dc,
          };
        })
        .filter((t): t is NonNullable<typeof t> => t !== null);

      if (targets.length === 0) {
        setErrorState({
          code: 'CONNECTION_INTERRUPTED',
          title: 'Peer channels still negotiating',
          message: 'Waiting for secure WebRTC links to open. Please try again in a moment.',
          recoveryActionLabel: 'Reconnect',
        });
        return;
      }

      setLaunchPulseActive(true);
      soundEngine.playLaunch(settings.soundEffects);

      try {
        await transferEngineRef.current?.startBroadcastBatch({
          targets,
          queuedFiles,
          triggeredBy,
        });
      } catch (err) {
        setLaunchPulseActive(false);
        setErrorState({
          code: 'TRANSFER_FAILED',
          title: 'Could not start transfer',
          message: err instanceof Error ? err.message : 'Unable to send files.',
        });
      }
    },
    [queuedFiles, peers, selectedPeerId, settings.soundEffects]
  );

  const acceptIncoming = useCallback(() => {
    if (!incomingOffer) return;
    transferEngineRef.current?.acceptIncomingOffer(incomingOffer.transferId);
    setIncomingOffer(null);
  }, [incomingOffer]);

  const declineIncoming = useCallback(() => {
    if (!incomingOffer) return;
    transferEngineRef.current?.declineIncomingOffer(incomingOffer.transferId);
    setIncomingOffer(null);
  }, [incomingOffer]);

  const pauseTransferById = useCallback((transferId: string) => {
    transferEngineRef.current?.pauseTransfer(transferId);
  }, []);

  const resumeTransferById = useCallback((transferId: string) => {
    transferEngineRef.current?.resumeTransfer(transferId);
  }, []);

  const cancelTransferById = useCallback((transferId: string) => {
    transferEngineRef.current?.cancelTransfer(transferId);
    setLaunchPulseActive(false);
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<VortexxSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        saveSettings(next);
        if (roomRef.current) {
          signalingRef.current?.send({
            type: 'update_device',
            deviceName: next.deviceName,
            discoverable: next.autoDiscovery,
          });
        }
        return next;
      });
    },
    []
  );

  const clearHistory = useCallback(() => {
    clearHistoryStorage();
    setHistory([]);
  }, []);

  const refreshNearby = useCallback(() => {
    signalingRef.current?.send({
      type: 'list_nearby',
      deviceId,
    });
  }, [deviceId]);

  const connectionPhase: ConnectionPhase = useMemo(() => {
    const connectedPeer = peers.find((p) => p.webrtcState === 'channel-open' || p.webrtcState === 'connected');
    if (connectedPeer) {
      if (!isOnline || connectedPeer.connectionMode === 'offline-direct') {
        return 'offline_p2p';
      }
      return connectedPeer.usingRelay ? 'relay_connected' : 'connected';
    }
    if (!isOnline) return 'offline';
    if (signalingStatus === 'connecting') return 'connecting_signaling';
    if (signalingStatus !== 'open') return 'error';
    if (!room) return 'idle';
    if (peers.length === 0) return 'waiting_for_peer';
    return 'negotiating_webrtc';
  }, [isOnline, signalingStatus, room, peers]);

  const openReceiveView = useCallback(() => {
    setActiveView('receive');
    const hasOfflinePeers = peersRef.current.some((p) => p.connectionMode === 'offline-direct');
    if (!isOnline) {
      if (offlinePairingRef.current.stage === 'idle') {
        void startOfflineOffer();
      }
      return;
    }
    if (!roomRef.current && !hasOfflinePeers) {
      startReceiveSession();
    }
  }, [isOnline, startReceiveSession, startOfflineOffer]);

  return {
    deviceId,
    deviceType,
    isOnline,
    signalingStatus,
    connectionPhase,
    activeView,
    setActiveView,
    openReceiveView,
    settings,
    updateSettings,
    history,
    clearHistory,
    room,
    peers,
    selectedPeerId,
    setSelectedPeerId,
    nearbyDevices,
    refreshNearby,
    turnConfigured,
    pairingLoading,
    serverUnreachable,
    startReceiveSession,
    joinSessionByCode,
    leaveSession,
    reconnectPeer,
    offlinePairing,
    startOfflineOffer,
    handleOfflineToken,
    resetOfflinePairing,
    queuedFiles,
    addFiles,
    removeQueuedFile,
    clearQueuedFiles,
    sendQueuedFiles,
    launchPulseActive,
    incomingOffer,
    acceptIncoming,
    declineIncoming,
    activeOutgoing,
    activeIncoming,
    sessionDownloads,
    removeSessionDownload: (id: string) => setSessionDownloads((prev) => prev.filter((f) => f.id !== id)),
    clearSessionDownloads: () => setSessionDownloads([]),
    lastCompletedTransfer,
    dismissOutgoingTransfer: () => setActiveOutgoing(null),
    dismissIncomingTransfer: () => setActiveIncoming(null),
    pauseTransferById,
    resumeTransferById,
    cancelTransferById,
    errorState,
    dismissError: () => setErrorState(null),
  };
}
