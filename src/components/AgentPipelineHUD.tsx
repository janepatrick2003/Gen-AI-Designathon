import React from 'react';
import { Activity, CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react';
import type { AgentStreamEntry } from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface AgentPipelineHUDProps {
  streamConnected: boolean;
  connectionNotice: string | null;
  entries: AgentStreamEntry[];
  onReconnect: () => void;
}

const CORE_NODES = [
  { id: 'telemetry_detector_agent', step: '01', name: 'Telemetry Detector' },
  { id: 'impact_assessor_agent', step: '02', name: 'Impact Assessor' },
  { id: 'recovery_planner_agent', step: '03', name: 'Recovery Planner' },
  { id: 'work_order_agent', step: '04', name: 'Work-Order Dispatch' },
] as const;

export const AgentPipelineHUD: React.FC<AgentPipelineHUDProps> = ({
  streamConnected,
  connectionNotice,
  entries,
  onReconnect,
}) => {
  return (
    <HoloCard3D intensity="subtle" className="p-4 space-y-3.5">
      <div
        aria-label="Live Autonomous Operations Pipeline"
        className="space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-50/10">
          <div className="flex items-center gap-2.5">
            <Activity
              className={`w-4 h-4 ${
                streamConnected ? 'text-sky-400' : 'text-amber-400'
              }`}
            />
            <h2 className="text-sm font-semibold text-slate-50">
              Autonomous Agent Execution Console
            </h2>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <span
              className={
                streamConnected
                  ? 'text-emerald-400 font-medium'
                  : 'text-amber-400 font-medium'
              }
            >
              {streamConnected ? 'Operations Link: Live' : 'Operations Link: Standby'}
            </span>
            {!streamConnected && (
              <button
                type="button"
                onClick={onReconnect}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium gloss-secondary text-slate-50 rounded"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Connect</span>
              </button>
            )}
          </div>
        </div>

        {connectionNotice && (
          <div className="tile-3d text-xs text-amber-300 bg-amber-950/35 border-amber-400/25 rounded-md px-3 py-2">
            {connectionNotice}
          </div>
        )}

        {/* Live 4-Node Pipeline Stepper in 3D Floating Tiles */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {CORE_NODES.map((node) => {
            const match = entries.find((e) => e.agent === node.id);
            const status = match?.status ?? 'idle';
            return (
              <div
                key={node.id}
                className={`tile-3d rounded-lg px-3 py-2.5 text-xs ${
                  status === 'running'
                    ? 'border-sky-400/70 bg-sky-500/15'
                    : status === 'completed'
                    ? 'border-emerald-400/45 bg-emerald-500/10'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-slate-400">
                    NODE {node.step}
                  </span>
                  {status === 'running' ? (
                    <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" />
                  ) : status === 'completed' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <span className="text-[11px] text-slate-500">Ready</span>
                  )}
                </div>
                <div className="mt-1 font-medium text-slate-100 truncate">
                  {node.name}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Execution Log */}
        {entries.length === 0 ? (
          <div className="text-xs text-slate-400">
            {streamConnected
              ? 'Agents standing by. Breach a telemetry parameter or dispatch an operation to watch live agent execution.'
              : 'Start the operations backend service to stream real-time agent decisions.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="tile-3d px-3 py-2 rounded-lg space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-50">
                    {entry.status === 'running' ? (
                      <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" />
                    ) : entry.status === 'completed' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-400" />
                    )}
                    <span>{entry.label}</span>
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {entry.timestamp}
                  </span>
                </div>
                <div className="text-xs text-slate-300">{entry.message}</div>
                {entry.tokenBuffer && (
                  <pre className="p-2 rounded bg-white/40 border border-slate-50/[0.06] font-mono text-[11px] text-sky-200 whitespace-pre-wrap break-words max-h-24 overflow-y-auto">
                    {entry.tokenBuffer.trim()}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </HoloCard3D>
  );
};
