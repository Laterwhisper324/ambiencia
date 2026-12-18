import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Activity,
  Radio,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { ConnectionStatus, ConnectionTelemetry, RoomListener } from '../types';
import { stripEmoji } from '../utils/icons';
import { isUiSoundsEnabled, setUiSoundsEnabled, uiSounds } from '../utils/uiSounds';

interface ConnectionBoardDrawerProps {
  open: boolean;
  onClose: () => void;
  connStatus: ConnectionStatus;
  telemetry: ConnectionTelemetry;
  roomCode: string;
  hostOnline: boolean;
  listenerCount: number;
  listeners?: RoomListener[];
  onForceResync: () => void;
  onPingNow: () => void;
}

const TRANSPORT_LABELS = {
  websocket: 'WebSocket direto',
  polling: 'Socket.IO polling',
  http: 'HTTP adaptativo',
} as const;

export const ConnectionBoardDrawer: React.FC<ConnectionBoardDrawerProps> = ({
  open,
  onClose,
  connStatus,
  telemetry,
  roomCode,
  hostOnline,
  listenerCount,
  listeners = [],
  onForceResync,
  onPingNow,
}) => {
  const shouldReduceMotion = useReducedMotion();
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [soundsOn, setSoundsOn] = useState<boolean>(() => isUiSoundsEnabled());

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const samples = telemetry.samples;
  const chartW = 340;
  const chartH = 112;
  const padX = 6;
  const padY = 10;
  const innerW = chartW - padX * 2;
  const innerH = chartH - padY * 2;

  const maxY = Math.max(80, ...samples.map((s) => s.rttMs), 1);
  const points = samples.map((s, idx) => {
    const x =
      samples.length === 1
        ? padX + innerW / 2
        : padX + (idx / (samples.length - 1)) * innerW;
    const y = padY + innerH - Math.min(1, s.rttMs / maxY) * innerH;
    return { x, y, rttMs: Math.round(s.rttMs), offsetMs: Math.round(s.offsetMs) };
  });

  const linePath =
    points.length > 0
      ? points.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ')
      : '';

  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(chartH - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(chartH - padY).toFixed(1)} Z`
      : '';

  const activePoint =
    hoveredIdx !== null && points[hoveredIdx]
      ? points[hoveredIdx]
      : points.length > 0
      ? points[points.length - 1]
      : null;

  const stabilityLabel =
    !telemetry.isOnline
      ? 'Sem internet'
      : telemetry.stabilityScore >= 85
      ? 'Estável'
      : telemetry.stabilityScore >= 60
      ? 'Oscilando'
      : 'Instável';

  const handleToggleSounds = () => {
    const next = !soundsOn;
    setSoundsOn(next);
    setUiSoundsEnabled(next);
    if (next) {
      uiSounds.success();
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="conn-drawer-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, pointerEvents: 'none' }}
          transition={{ duration: shouldReduceMotion ? 0.01 : 0.2, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-50 flex justify-end modal-scrim"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="conn-board-title"
            initial={shouldReduceMotion ? { opacity: 0 } : { x: '100%', opacity: 0.9 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { x: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { x: '100%', opacity: 0.9 }}
            transition={{
              duration: shouldReduceMotion ? 0.01 : 0.28,
              ease: [0.32, 0.72, 0, 1],
            }}
            className="w-full max-w-md h-full bg-bg-surface border-l border-border-strong text-ink-primary flex flex-col overflow-hidden"
          >
            {/* Cabecalho */}
            <div className="flex items-center justify-between border-b border-border-default px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-sharp border border-border-default bg-bg-base flex items-center justify-center">
                  <Activity className="w-4 h-4 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <div>
                  <h2
                    id="conn-board-title"
                    className="font-display text-xl uppercase tracking-wide text-ink-primary"
                  >
                    Telemetria da Sala
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Sala {roomCode} · Diagnóstico em tempo real
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar painel de conectividade"
                className="ui-transition rounded-sharp p-1.5 text-ink-muted hover:text-ink-primary hover:bg-bg-surface-2"
              >
                <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {/* Corpo rolavel */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Status geral + pontuacao de estabilidade */}
              <div className="rounded-sharp border border-border-default bg-bg-base p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
                    {connStatus === 'connected' && telemetry.isOnline ? (
                      <Wifi className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                    ) : connStatus === 'reconnecting' ? (
                      <RefreshCw className="w-4 h-4 animate-spin" strokeWidth={1.5} aria-hidden="true" />
                    ) : (
                      <WifiOff className="w-4 h-4 text-ink-muted" strokeWidth={1.5} aria-hidden="true" />
                    )}
                    <span>{stabilityLabel}</span>
                  </div>
                  <span className="font-display text-2xl tabular-nums text-ink-primary">
                    {telemetry.stabilityScore}%
                  </span>
                </div>

                <div
                  className="h-1.5 w-full bg-border-default overflow-hidden rounded-sharp"
                  aria-hidden="true"
                >
                  <div
                    className="h-full bg-ink-primary ui-transition"
                    style={{ width: `${telemetry.stabilityScore}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs text-ink-dim">
                  <span>{TRANSPORT_LABELS[telemetry.transport]}</span>
                  <span className="tabular-nums">
                    Reconexões: {telemetry.reconnectCount}
                  </span>
                </div>
              </div>

              {/* Grafico Board UI de latencia RTT */}
              <div className="rounded-sharp border border-border-default bg-bg-base p-4 space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-ink-primary">
                      Latência ida e volta (RTT)
                    </h3>
                    <p className="text-xs text-ink-dim">
                      Últimas {samples.length} medições NTP
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-display text-xl text-ink-primary">
                      {activePoint ? `${activePoint.rttMs} ms` : '--'}
                    </span>
                    <span className="block text-xs text-ink-dim">
                      Jitter {telemetry.jitterMs} ms
                    </span>
                  </div>
                </div>

                <div className="relative w-full">
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="w-full h-28 overflow-visible"
                    role="img"
                    aria-label={`Gráfico de latência RTT, média de ${telemetry.avgRttMs} milissegundos`}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <defs>
                      <linearGradient id="boardMonoArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {/* Linhas pontilhadas de referencia */}
                    {[0.25, 0.5, 0.75, 1].map((ratio) => {
                      const y = padY + innerH * ratio;
                      return (
                        <line
                          key={ratio}
                          x1={padX}
                          y1={y}
                          x2={chartW - padX}
                          y2={y}
                          stroke="currentColor"
                          strokeOpacity="0.16"
                          strokeDasharray="2 3"
                          strokeWidth="1"
                        />
                      );
                    })}

                    {areaPath && <path d={areaPath} fill="url(#boardMonoArea)" />}
                    {linePath && (
                      <path
                        d={linePath}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}

                    {points.map((pt, idx) => (
                      <g key={idx}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={hoveredIdx === idx ? 4 : 2.2}
                          fill="currentColor"
                          fillOpacity={hoveredIdx === idx ? 1 : 0.75}
                        />
                        <rect
                          x={pt.x - 8}
                          y={0}
                          width={16}
                          height={chartH}
                          fill="transparent"
                          onMouseEnter={() => setHoveredIdx(idx)}
                        />
                      </g>
                    ))}
                  </svg>

                  {samples.length === 0 && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-ink-dim">
                      Coletando primeiras amostras de rede…
                    </div>
                  )}
                </div>

                <div className="divider-dotted pt-3 grid grid-cols-3 gap-2 text-xs tabular-nums">
                  <div>
                    <span className="block text-ink-dim">Mínimo</span>
                    <span className="font-semibold text-ink-primary">
                      {telemetry.minRttMs} ms
                    </span>
                  </div>
                  <div>
                    <span className="block text-ink-dim">Média</span>
                    <span className="font-semibold text-ink-primary">
                      {telemetry.avgRttMs} ms
                    </span>
                  </div>
                  <div>
                    <span className="block text-ink-dim">Máximo</span>
                    <span className="font-semibold text-ink-primary">
                      {telemetry.maxRttMs} ms
                    </span>
                  </div>
                </div>
              </div>

              {/* Cards de metricas complementares */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-ink-dim">
                    <ShieldCheck className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>Offset NTP</span>
                  </div>
                  <p className="font-display text-lg tabular-nums text-ink-primary">
                    {telemetry.clockOffsetMs >= 0 ? `+${telemetry.clockOffsetMs}` : telemetry.clockOffsetMs} ms
                  </p>
                  <p className="text-xs text-ink-dim">
                    Filtro mediana ativo
                  </p>
                </div>

                <div className="rounded-sharp border border-border-default bg-bg-base p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-ink-dim">
                    <Users className="w-3.5 h-3.5 text-ink-primary" strokeWidth={1.5} aria-hidden="true" />
                    <span>Participantes</span>
                  </div>
                  <p className="font-display text-lg tabular-nums text-ink-primary">
                    {listenerCount} {listenerCount === 1 ? 'ouvinte' : 'ouvintes'}
                  </p>
                  <p className="text-xs text-ink-dim">
                    {hostOnline ? 'Mestre online' : 'Mestre offline'}
                  </p>
                </div>
              </div>

              {/* Lista compacta de ouvintes conectados */}
              <div className="rounded-sharp border border-border-default bg-bg-base overflow-hidden">
                <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border-default">
                  <span className="text-xs font-medium text-ink-primary">
                    Ouvintes conectados
                  </span>
                  <span className="text-xs tabular-nums text-ink-dim">
                    {listeners.length > 0 ? listeners.length : listenerCount}
                  </span>
                </div>

                {listeners.length > 0 ? (
                  <ul className="divide-y divide-border-default max-h-44 overflow-y-auto">
                    {listeners.map((listener) => {
                      const safeName = stripEmoji(listener.name);
                      return (
                        <li
                          key={listener.id}
                          className="flex items-center justify-between gap-2.5 px-3.5 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <User
                              className="w-3.5 h-3.5 text-ink-muted shrink-0"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span
                              className={
                                safeName
                                  ? 'text-ink-primary font-medium truncate'
                                  : 'text-ink-muted truncate'
                              }
                            >
                              {safeName || 'Ouvinte sem nome'}
                            </span>
                          </div>
                          <span className="text-xs text-ink-dim shrink-0">Na sala</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="px-3.5 py-3 text-xs text-ink-dim">
                    {listenerCount > 0
                      ? `${listenerCount} ${
                          listenerCount === 1 ? 'ouvinte conectado' : 'ouvintes conectados'
                        } sem identificação.`
                      : 'Nenhum ouvinte conectado no momento.'}
                  </p>
                )}
              </div>

              {/* Acoes de recuperacao instantanea */}
              <div className="divider-dotted pt-5 space-y-2.5">
                <p className="text-xs font-medium text-ink-muted">
                  Recuperação e ajuste rápido
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.tap();
                      onForceResync();
                    }}
                    className="btn-primary px-3.5 py-2.5 text-xs uppercase"
                  >
                    <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Ressincronizar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      uiSounds.tap();
                      onPingNow();
                    }}
                    className="btn-outline px-3.5 py-2.5 text-xs uppercase"
                  >
                    <Radio className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>Medir ping</span>
                  </button>
                </div>
              </div>

              {/* Preferencia Bencho: Sons tateis de interface */}
              <div className="divider-dotted pt-5">
                <div className="rounded-sharp border border-border-default bg-bg-base p-4 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                      {soundsOn ? (
                        <Volume2 className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <VolumeX className="w-3.5 h-3.5 text-ink-dim" strokeWidth={1.5} aria-hidden="true" />
                      )}
                      <span>Sons táteis de interface</span>
                    </div>
                    <p className="text-xs text-ink-dim">
                      Feedback sonoro discreto ao trocar cenas e interagir.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={soundsOn}
                    onClick={handleToggleSounds}
                    className={`ui-transition px-3 py-1.5 rounded-sharp border text-xs font-semibold shrink-0 ${
                      soundsOn
                        ? 'bg-accent text-accent-ink border-accent'
                        : 'bg-bg-surface text-ink-muted border-border-default hover:border-border-strong hover:text-ink-primary'
                    }`}
                  >
                    {soundsOn ? 'Ligado' : 'Desligado'}
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
