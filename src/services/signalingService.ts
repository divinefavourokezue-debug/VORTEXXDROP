import { SignalingIncomingMessage, SignalingOutgoingMessage } from '../types/vortexx';

type MessageHandler = (msg: SignalingIncomingMessage) => void;
type StatusHandler = (status: 'connecting' | 'open' | 'closed' | 'error') => void;

export class SignalingService {
  private ws: WebSocket | null = null;
  private messageHandlers = new Set<MessageHandler>();
  private statusHandlers = new Set<StatusHandler>();
  private reconnectTimer: number | null = null;
  private connectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectAttempt = 0;
  private manuallyClosed = false;
  private pendingQueue: string[] = [];
  private onlineListenerBound = false;

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    if (!this.onlineListenerBound && typeof window !== 'undefined') {
      this.onlineListenerBound = true;
      window.addEventListener('online', this.handleWindowOnline);
    }
    this.manuallyClosed = false;
    this.notifyStatus('connecting');

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      this.clearConnectTimer();
      this.connectTimer = window.setTimeout(() => {
        if (this.ws === ws && ws.readyState === WebSocket.CONNECTING) {
          try {
            ws.close();
          } catch {
            // Ignore close error on timed-out socket
          }
        }
      }, 7000);

      ws.onopen = () => {
        this.clearConnectTimer();
        this.reconnectAttempt = 0;
        this.notifyStatus('open');
        this.startHeartbeat();
        while (this.pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const item = this.pendingQueue.shift();
          if (item) ws.send(item);
        }
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as SignalingIncomingMessage;
          if (parsed.type === 'pong') return;
          for (const handler of this.messageHandlers) {
            handler(parsed);
          }
        } catch {
          // Ignore malformed messages
        }
      };

      ws.onerror = () => {
        this.clearConnectTimer();
        this.notifyStatus('error');
      };

      ws.onclose = () => {
        this.clearConnectTimer();
        this.stopHeartbeat();
        this.ws = null;
        this.notifyStatus('closed');
        if (!this.manuallyClosed) {
          this.scheduleReconnect();
        }
      };
    } catch {
      this.clearConnectTimer();
      this.notifyStatus('error');
      if (!this.manuallyClosed) {
        this.scheduleReconnect();
      }
    }
  }

  reconnectNow(): void {
    this.manuallyClosed = false;
    this.reconnectAttempt = 0;
    this.clearConnectTimer();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws && this.ws.readyState !== WebSocket.OPEN) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    if (!this.ws) {
      this.connect();
    }
  }

  disconnect(): void {
    this.manuallyClosed = true;
    this.clearConnectTimer();
    this.stopHeartbeat();
    if (this.onlineListenerBound && typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleWindowOnline);
      this.onlineListenerBound = false;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.notifyStatus('closed');
  }

  private handleWindowOnline = (): void => {
    if (this.manuallyClosed) return;
    this.reconnectAttempt = 0;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
      this.connect();
    }
  };

  send(msg: SignalingOutgoingMessage): void {
    const serialized = JSON.stringify(msg);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(serialized);
    } else {
      this.pendingQueue.push(serialized);
      if (this.pendingQueue.length > 200) {
        this.pendingQueue.shift();
      }
      if (!this.ws && !this.manuallyClosed) {
        this.connect();
      }
    }
  }

  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  private notifyStatus(status: 'connecting' | 'open' | 'closed' | 'error'): void {
    for (const handler of this.statusHandlers) {
      handler(status);
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, 25_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearConnectTimer(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    const delay = Math.min(4000, 800 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manuallyClosed) {
        this.connect();
      }
    }, delay);
  }
}
