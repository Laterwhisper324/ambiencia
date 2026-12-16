import { useCallback, useEffect, useRef, useState } from 'react';
import type { ConnectionTelemetry, LatencySample, TransportKind } from '../types';

const MAX_SAMPLES = 24;

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function computeStabilityScore(
  samples: LatencySample[],
  jitterMs: number,
  transport: TransportKind,
  reconnectCount: number,
  isOnline: boolean
): number {
  if (!isOnline) return 0;
  let score = 100;

  if (samples.length > 0) {
    const latestAvg =
      samples.slice(-6).reduce((acc, s) => acc + s.rttMs, 0) /
      Math.min(6, samples.length);
    if (latestAvg > 600) score -= 35;
    else if (latestAvg > 300) score -= 20;
    else if (latestAvg > 150) score -= 8;
  }

  if (jitterMs > 150) score -= 22;
  else if (jitterMs > 70) score -= 12;
  else if (jitterMs > 30) score -= 5;

  if (transport === 'http') score -= 18;
  else if (transport === 'polling') score -= 8;

  score -= Math.min(20, reconnectCount * 4);
  return Math.max(5, Math.min(100, Math.round(score)));
}

/**
 * Gerencia amostras NTP com filtro de outliers (descarta picos de RTT e usa mediana)
 * e calcula metricas em tempo real para o painel Board UI de conectividade.
 */
export function useConnectionTelemetry() {
  const samplesRef = useRef<LatencySample[]>([]);
  const clockOffsetMsRef = useRef<number>(0);
  const oneWayLatencySecRef = useRef<number>(0);
  const transportRef = useRef<TransportKind>('http');
  const reconnectCountRef = useRef<number>(0);

  const [telemetry, setTelemetry] = useState<ConnectionTelemetry>({
    samples: [],
    rttMs: 0,
    avgRttMs: 0,
    minRttMs: 0,
    maxRttMs: 0,
    jitterMs: 0,
    clockOffsetMs: 0,
    stabilityScore: 100,
    transport: 'http',
    reconnectCount: 0,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    lastSyncAt: null,
  });

  const publishTelemetry = useCallback((isOnlineOverride?: boolean) => {
    const list = samplesRef.current;
    const isOnline =
      typeof isOnlineOverride === 'boolean'
        ? isOnlineOverride
        : typeof navigator !== 'undefined'
        ? navigator.onLine
        : true;

    const rtts = list.map((s) => s.rttMs);
    const latestRtt = list.length > 0 ? list[list.length - 1].rttMs : 0;
    const avgRttMs =
      rtts.length > 0 ? Math.round(rtts.reduce((a, b) => a + b, 0) / rtts.length) : 0;
    const minRttMs = rtts.length > 0 ? Math.round(Math.min(...rtts)) : 0;
    const maxRttMs = rtts.length > 0 ? Math.round(Math.max(...rtts)) : 0;

    // Jitter = media das diferencas absolutas consecutivas de RTT
    let jitterMs = 0;
    if (rtts.length >= 2) {
      let diffSum = 0;
      for (let i = 1; i < rtts.length; i++) {
        diffSum += Math.abs(rtts[i] - rtts[i - 1]);
      }
      jitterMs = Math.round(diffSum / (rtts.length - 1));
    }

    const stabilityScore = computeStabilityScore(
      list,
      jitterMs,
      transportRef.current,
      reconnectCountRef.current,
      isOnline
    );

    setTelemetry({
      samples: [...list],
      rttMs: Math.round(latestRtt),
      avgRttMs,
      minRttMs,
      maxRttMs,
      jitterMs,
      clockOffsetMs: Math.round(clockOffsetMsRef.current),
      stabilityScore,
      transport: transportRef.current,
      reconnectCount: reconnectCountRef.current,
      isOnline,
      lastSyncAt: list.length > 0 ? list[list.length - 1].ts : null,
    });
  }, []);

  const recordSample = useCallback(
    (clientSentAt: number, serverNow: number) => {
      const receivedAt = Date.now();
      const rttMs = Math.max(0, Math.min(15000, receivedAt - clientSentAt));
      const offsetMs = serverNow - (clientSentAt + rttMs / 2);

      const list = samplesRef.current;
      list.push({ ts: receivedAt, rttMs, offsetMs });
      if (list.length > MAX_SAMPLES) {
        list.shift();
      }

      // Usa a metade de menor RTT das ultimas 8 amostras para descartar picos de Wi-Fi
      const recent = list.slice(-8);
      const bestHalf = [...recent]
        .sort((a, b) => a.rttMs - b.rttMs)
        .slice(0, Math.max(1, Math.ceil(recent.length / 2)));

      clockOffsetMsRef.current = computeMedian(bestHalf.map((s) => s.offsetMs));
      const bestRttMedian = computeMedian(bestHalf.map((s) => s.rttMs));
      oneWayLatencySecRef.current = bestRttMedian / 2000;

      publishTelemetry();
    },
    [publishTelemetry]
  );

  const setTransport = useCallback(
    (next: TransportKind) => {
      if (transportRef.current !== next) {
        transportRef.current = next;
        publishTelemetry();
      }
    },
    [publishTelemetry]
  );

  const recordReconnect = useCallback(() => {
    reconnectCountRef.current += 1;
    publishTelemetry();
  }, [publishTelemetry]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => publishTelemetry(true);
    const handleOffline = () => publishTelemetry(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [publishTelemetry]);

  return {
    telemetry,
    clockOffsetMsRef,
    oneWayLatencySecRef,
    hasSamplesRef: samplesRef,
    recordSample,
    setTransport,
    recordReconnect,
  };
}
