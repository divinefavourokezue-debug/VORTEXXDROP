export type MotionPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

interface DeviceMotionEventConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface GenericSensorLike {
  x: number | null;
  y: number | null;
  z: number | null;
  addEventListener: (event: string, cb: () => void) => void;
  start: () => void;
  stop: () => void;
}

export function checkMotionSupport(): {
  supported: boolean;
  requiresExplicitPermission: boolean;
} {
  if (typeof window === 'undefined') {
    return { supported: false, requiresExplicitPermission: false };
  }
  const hasDeviceMotion = 'DeviceMotionEvent' in window;
  const hasGenericSensor = 'LinearAccelerationSensor' in window || 'Accelerometer' in window;
  if (!hasDeviceMotion && !hasGenericSensor) {
    return { supported: false, requiresExplicitPermission: false };
  }
  const ctor = (window.DeviceMotionEvent || {}) as unknown as DeviceMotionEventConstructorWithPermission;
  return {
    supported: true,
    requiresExplicitPermission: typeof ctor.requestPermission === 'function',
  };
}

let sessionPermissionCache: MotionPermissionState | null = null;

export function getInitialMotionPermission(): MotionPermissionState {
  if (sessionPermissionCache) return sessionPermissionCache;
  const { supported, requiresExplicitPermission } = checkMotionSupport();
  if (!supported) return 'unsupported';
  return requiresExplicitPermission ? 'prompt' : 'granted';
}

export async function requestMotionPermission(): Promise<MotionPermissionState> {
  const { supported, requiresExplicitPermission } = checkMotionSupport();
  if (!supported) return 'unsupported';

  if (!requiresExplicitPermission) {
    sessionPermissionCache = 'granted';
    return 'granted';
  }

  try {
    const ctor = window.DeviceMotionEvent as unknown as DeviceMotionEventConstructorWithPermission;
    const result = await ctor.requestPermission!();
    const mapped: MotionPermissionState = result === 'granted' ? 'granted' : 'denied';
    sessionPermissionCache = mapped;
    return mapped;
  } catch {
    sessionPermissionCache = 'denied';
    return 'denied';
  }
}

const SENSITIVITY_CONFIG: Record<
  'low' | 'medium' | 'high',
  { threshold: number; singlePeakTrigger: number; minPeaks: number }
> = {
  low: { threshold: 13.5, singlePeakTrigger: 22.0, minPeaks: 2 },
  medium: { threshold: 8.5, singlePeakTrigger: 15.5, minPeaks: 2 },
  high: { threshold: 5.8, singlePeakTrigger: 11.0, minPeaks: 2 },
};

export interface ShakeDetectorHandle {
  stop: () => void;
}

export function startShakeDetection(options: {
  sensitivity: 'low' | 'medium' | 'high';
  cooldownMs?: number;
  onShake: () => void;
  onIntensity?: (normalized: number) => void;
  onSensorActive?: () => void;
}): ShakeDetectorHandle {
  const cooldownMs = options.cooldownMs ?? 2200;
  const { threshold, singlePeakTrigger, minPeaks } = SENSITIVITY_CONFIG[options.sensitivity];

  let lastTriggerTime = 0;
  let lastUiEmit = 0;
  let lastEventTime = 0;
  let lastPeakTime = 0;
  let peakTimestamps: number[] = [];

  let gravity: { x: number; y: number; z: number } | null = null;
  let prevRaw: { x: number; y: number; z: number } | null = null;
  let notifiedActive = false;
  let hasAccelReading = false;
  let peakHoldIntensity = 0;

  const markActive = () => {
    if (!notifiedActive) {
      notifiedActive = true;
      options.onSensorActive?.();
    }
  };

  const evaluateForce = (shakeForce: number, now: number) => {
    const normalized = Math.min(1, shakeForce / threshold);
    peakHoldIntensity = Math.max(peakHoldIntensity * 0.88, normalized);

    if (options.onIntensity && now - lastUiEmit >= 45) {
      lastUiEmit = now;
      options.onIntensity(peakHoldIntensity);
    }

    if (now - lastTriggerTime <= cooldownMs) {
      return;
    }

    // Immediate launch on a single sharp, decisive shake
    if (shakeForce >= singlePeakTrigger) {
      lastTriggerTime = now;
      lastPeakTime = now;
      peakTimestamps = [];
      options.onShake();
      return;
    }

    // Oscillation detection: count distinct peaks separated by >= 110ms within 1.4s
    if (shakeForce >= threshold && now - lastPeakTime >= 110) {
      lastPeakTime = now;
      peakTimestamps = peakTimestamps.filter((t) => now - t <= 1400);
      peakTimestamps.push(now);

      if (peakTimestamps.length >= minPeaks) {
        lastTriggerTime = now;
        peakTimestamps = [];
        options.onShake();
      }
    }
  };

  const handleDeviceMotion = (event: DeviceMotionEvent) => {
    const now = Date.now();
    const dt = lastEventTime > 0 ? Math.min(200, Math.max(5, now - lastEventTime)) : 16;
    lastEventTime = now;

    const lin = event.acceleration;
    const grav = event.accelerationIncludingGravity;
    const rot = event.rotationRate;

    let shakeForce = 0;

    if (
      lin !== null &&
      lin.x !== null &&
      lin.y !== null &&
      lin.z !== null &&
      (Math.abs(lin.x) > 0.02 || Math.abs(lin.y) > 0.02 || Math.abs(lin.z) > 0.02)
    ) {
      hasAccelReading = true;
      markActive();
      const linMag = Math.sqrt(lin.x ** 2 + lin.y ** 2 + lin.z ** 2);
      shakeForce = Math.max(shakeForce, linMag);
    }

    if (
      grav !== null &&
      grav.x !== null &&
      grav.y !== null &&
      grav.z !== null &&
      (Math.abs(grav.x) > 0.02 || Math.abs(grav.y) > 0.02 || Math.abs(grav.z) > 0.02)
    ) {
      hasAccelReading = true;
      markActive();

      const gx = grav.x;
      const gy = grav.y;
      const gz = grav.z;

      if (!gravity) {
        gravity = { x: gx, y: gy, z: gz };
      } else {
        // Time-compensated exponential low-pass filter isolates gravity from wrist shake
        const alpha = Math.exp(-dt / 180);
        gravity.x = alpha * gravity.x + (1 - alpha) * gx;
        gravity.y = alpha * gravity.y + (1 - alpha) * gy;
        gravity.z = alpha * gravity.z + (1 - alpha) * gz;
      }

      const gNorm = Math.sqrt(gravity.x ** 2 + gravity.y ** 2 + gravity.z ** 2);
      // Auto-scale if device/WebView reports gravity in ~1.0 G-units instead of 9.81 m/s^2
      const unitScale = gNorm > 0.45 && gNorm < 2.4 ? 9.81 : 1;

      const lx = (gx - gravity.x) * unitScale;
      const ly = (gy - gravity.y) * unitScale;
      const lz = (gz - gravity.z) * unitScale;
      const hpMag = Math.sqrt(lx ** 2 + ly ** 2 + lz ** 2);
      shakeForce = Math.max(shakeForce, hpMag);

      if (prevRaw) {
        const dx = (gx - prevRaw.x) * unitScale;
        const dy = (gy - prevRaw.y) * unitScale;
        const dz = (gz - prevRaw.z) * unitScale;
        const deltaMag = Math.sqrt(dx ** 2 + dy ** 2 + dz ** 2);
        shakeForce = Math.max(shakeForce, deltaMag * 0.85);
      }
      prevRaw = { x: gx, y: gy, z: gz };
    }

    // Fallback for rare devices where accelerometer is null/zero but gyroscope rotationRate is active
    if (
      !hasAccelReading &&
      rot &&
      rot.alpha !== null &&
      rot.beta !== null &&
      rot.gamma !== null &&
      (Math.abs(rot.alpha) > 0.5 || Math.abs(rot.beta) > 0.5 || Math.abs(rot.gamma) > 0.5)
    ) {
      markActive();
      const rotMag = Math.sqrt(rot.alpha ** 2 + rot.beta ** 2 + rot.gamma ** 2);
      // 220 deg/s brisk shake maps to ~8.8 m/s^2 equivalent force
      shakeForce = Math.max(shakeForce, rotMag * 0.04);
    }

    if (notifiedActive) {
      evaluateForce(shakeForce, now);
    }
  };

  if ('DeviceMotionEvent' in window) {
    window.addEventListener('devicemotion', handleDeviceMotion, { passive: true });
  }

  // Fallback to W3C Generic Sensor API if DeviceMotionEvent delivers no readings within 900ms
  let genericSensor: GenericSensorLike | null = null;
  let genericGravity: { x: number; y: number; z: number } | null = null;
  let genericLastTime = 0;

  const fallbackTimer = window.setTimeout(() => {
    if (notifiedActive) return;

    const win = window as unknown as {
      LinearAccelerationSensor?: new (opts?: { frequency?: number }) => GenericSensorLike;
      Accelerometer?: new (opts?: { frequency?: number }) => GenericSensorLike;
    };

    try {
      if (win.LinearAccelerationSensor) {
        const sensor = new win.LinearAccelerationSensor({ frequency: 60 });
        sensor.addEventListener('reading', () => {
          if (sensor.x === null || sensor.y === null || sensor.z === null) return;
          markActive();
          const mag = Math.sqrt(sensor.x ** 2 + sensor.y ** 2 + sensor.z ** 2);
          evaluateForce(mag, Date.now());
        });
        sensor.start();
        genericSensor = sensor;
      } else if (win.Accelerometer) {
        const sensor = new win.Accelerometer({ frequency: 60 });
        sensor.addEventListener('reading', () => {
          if (sensor.x === null || sensor.y === null || sensor.z === null) return;
          const now = Date.now();
          const dt = genericLastTime > 0 ? Math.min(200, Math.max(5, now - genericLastTime)) : 16;
          genericLastTime = now;
          markActive();

          if (!genericGravity) {
            genericGravity = { x: sensor.x, y: sensor.y, z: sensor.z };
          } else {
            const alpha = Math.exp(-dt / 180);
            genericGravity.x = alpha * genericGravity.x + (1 - alpha) * sensor.x;
            genericGravity.y = alpha * genericGravity.y + (1 - alpha) * sensor.y;
            genericGravity.z = alpha * genericGravity.z + (1 - alpha) * sensor.z;
          }

          const hpMag = Math.sqrt(
            (sensor.x - genericGravity.x) ** 2 +
              (sensor.y - genericGravity.y) ** 2 +
              (sensor.z - genericGravity.z) ** 2
          );
          evaluateForce(hpMag, now);
        });
        sensor.start();
        genericSensor = sensor;
      }
    } catch {
      // Generic Sensor API unavailable or blocked by permissions
    }
  }, 900);

  return {
    stop: () => {
      window.clearTimeout(fallbackTimer);
      if ('DeviceMotionEvent' in window) {
        window.removeEventListener('devicemotion', handleDeviceMotion);
      }
      try {
        genericSensor?.stop();
      } catch {
        // Ignore stop failure
      }
    },
  };
}
