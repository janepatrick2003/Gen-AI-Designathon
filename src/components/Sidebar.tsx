import React from 'react';
import {
  Activity,
  CheckSquare,
  GitBranch,
  Layers,
  Pause,
  Play,
  Radio,
} from 'lucide-react';
import type { FeedEvent, WorkflowStage } from '../types/operations';

interface SidebarProps {
  activeStage: WorkflowStage;
  onSelectStage: (stage: WorkflowStage) => void;
  events: FeedEvent[];
  selectedEventId: string;
  onSelectEvent: (id: string) => void;
  isFeedLive: boolean;
  onToggleFeedLive: () => void;
  hasSelectedOption: boolean;
  backendConnected: boolean;
  llmProviderLabel: string;
}

const STAGES: {
  id: WorkflowStage;
  step: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'feed', step: '01', label: 'Feed & Simulator', icon: Radio },
  { id: 'impact', step: '02', label: 'Impacted Operations', icon: Layers },
  { id: 'recovery', step: '03', label: 'Recovery Options', icon: GitBranch },
  { id: 'approval', step: '04', label: 'Approval & Alerts', icon: CheckSquare },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeStage,
  onSelectStage,
  events,
  selectedEventId,
  onSelectEvent,
  isFeedLive,
  onToggleFeedLive,
  hasSelectedOption,
  backendConnected,
  llmProviderLabel,
}) => {
  return (
    <aside className="w-64 shrink-0 border-r border-white/10 bg-[#080D1A]/85 backdrop-blur-2xl flex flex-col justify-between min-h-screen">
      <div>
        {/* Brand Header */}
        <div className="h-14 px-5 flex items-center border-b border-white/10">
          <span className="font-semibold text-base tracking-tight text-white whitespace-nowrap">
            Meridian Dispatch
          </span>
        </div>

        {/* Workflow Steps */}
        <div className="px-3 py-5 border-b border-white/10">
          <div className="px-2 mb-2 text-xs font-medium text-slate-400">
            Recovery Workflow
          </div>
          <nav className="space-y-1" aria-label="Recovery Workflow Steps">
            {STAGES.map((stage) => {
              const Icon = stage.icon;
              const isActive = activeStage === stage.id;
              const isApprovalLocked = stage.id === 'approval' && !hasSelectedOption;

              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onSelectStage(stage.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                    isActive
                      ? 'gloss-primary text-white'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{stage.label}</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive
                        ? 'text-sky-100'
                        : isApprovalLocked
                        ? 'text-slate-600'
                        : 'text-slate-400'
                    }`}
                  >
                    {stage.step}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Active Incidents Queue */}
        <div className="px-3 py-5">
          <div className="px-2 mb-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              SQLite Event Log ({events.length})
            </span>
          </div>
          <div className="space-y-1.5 max-h-[320px] overflow-y-auto pr-0.5">
            {events.map((evt) => {
              const selected = evt.id === selectedEventId;
              const severityTextClass =
                evt.severity === 'Critical'
                  ? 'text-rose-400'
                  : evt.severity === 'High'
                  ? 'text-amber-400'
                  : 'text-sky-300';

              return (
                <button
                  key={evt.id}
                  type="button"
                  onClick={() => onSelectEvent(evt.id)}
                  className={`w-full text-left px-2.5 py-2 rounded-md transition-all border ${
                    selected
                      ? 'bg-white/[0.08] border-sky-400/40 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'bg-transparent border-transparent hover:bg-white/[0.04] text-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-slate-100 tabular-nums">
                      {evt.id}
                    </span>
                    <span className={`font-medium ${severityTextClass}`}>
                      {evt.severity}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-200 font-medium truncate">
                    {evt.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                    <span>{evt.source === 'weather' ? 'Weather' : 'Asset Health'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{evt.lifecycle}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Backend Mode & Telemetry Pulse */}
      <div className="p-4 border-t border-white/10 space-y-3">
        <div className="text-[11px] text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>Backend</span>
            <span className={backendConnected ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
              {backendConnected ? 'Python FastAPI' : 'Preview Fallback'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>LLM</span>
            <span className="font-mono text-slate-300 truncate max-w-[140px]">
              {llmProviderLabel}
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Activity className="w-3.5 h-3.5 text-sky-400" />
              <span>Telemetry Stream</span>
            </span>
            <span className="text-xs font-mono text-slate-400">
              {isFeedLive ? 'Active' : 'Paused'}
            </span>
          </div>
          <button
            type="button"
            onClick={onToggleFeedLive}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md text-slate-200 gloss-secondary transition-all whitespace-nowrap"
          >
            {isFeedLive ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>Pause Telemetry Pulse</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Resume Telemetry Pulse</span>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
};
