import React from 'react';
import {
  ArrowLeft,
  Camera,
  CheckSquare,
  GitBranch,
  Layers,
  Mic,
  Radio,
  Wrench,
} from 'lucide-react';
import { APP_TAGLINE, BackOnTrackLogo } from './BackOnTrackLogo';
import type { FeedEvent, WorkflowStage } from '../types/operations';

interface SidebarProps {
  activeStage: WorkflowStage;
  onSelectStage: (stage: WorkflowStage) => void;
  events: FeedEvent[];
  selectedEventId: string;
  onSelectEvent: (id: string) => void;
  hasSelectedOption: boolean;
  streamConnected: boolean;
  onBackToLanding: () => void;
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

const AGENT_DESKS: {
  id: WorkflowStage;
  step: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'voice', step: '05', label: 'Voice Rebooking', icon: Mic },
  { id: 'vision', step: '06', label: 'Vision Queue Desk', icon: Camera },
  { id: 'work_orders', step: '07', label: 'Work Orders', icon: Wrench },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeStage,
  onSelectStage,
  events,
  selectedEventId,
  onSelectEvent,
  hasSelectedOption,
  streamConnected,
  onBackToLanding,
}) => {
  return (
    <aside className="w-64 shrink-0 border-r border-[#B9C9E2]/50 bg-[#F7FAFF]/95 backdrop-blur-2xl flex flex-col justify-between min-h-screen">
      <div>
        {/* Brand Header */}
        <div className="px-5 py-3 flex flex-col gap-1.5 border-b border-[#B9C9E2]/50">
          <BackOnTrackLogo size="sm" />
          <span className="text-[10.5px] font-medium text-slate-500 leading-snug">
            {APP_TAGLINE}
          </span>
        </div>

        {/* Workflow Steps */}
        <div className="px-3 py-5 border-b border-[#B9C9E2]/45">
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
                      : 'text-slate-300 hover:bg-slate-50/[0.06] hover:text-slate-50'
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
                        ? 'text-white/80'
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

        {/* Autonomous Station & Field Agents */}
        <div className="px-3 py-4 border-b border-[#B9C9E2]/45">
          <div className="px-2 mb-2 text-xs font-medium text-slate-400">
            Autonomous Agents
          </div>
          <nav className="space-y-1" aria-label="Autonomous Field Agents">
            {AGENT_DESKS.map((desk) => {
              const Icon = desk.icon;
              const isActive = activeStage === desk.id;
              return (
                <button
                  key={desk.id}
                  type="button"
                  onClick={() => onSelectStage(desk.id)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-md text-sm font-medium transition-all whitespace-nowrap ${
                    isActive
                      ? 'gloss-primary text-white'
                      : 'text-slate-300 hover:bg-slate-50/[0.06] hover:text-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">{desk.label}</span>
                  </span>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      isActive ? 'text-white/80' : 'text-slate-400'
                    }`}
                  >
                    {desk.step}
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
              Incident Queue ({events.length})
            </span>
          </div>
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-0.5">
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
                  className={`w-full text-left px-2.5 py-2 rounded-md transition-all ${
                    selected
                      ? 'tile-3d border-sky-400/50 bg-sky-500/15 text-slate-50'
                      : 'border border-transparent hover:bg-slate-50/[0.04] text-slate-300'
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

      {/* Operations Link & Return */}
      <div className="p-4 border-t border-[#B9C9E2]/45 space-y-3">
        <div className="text-[11px] text-slate-400 flex items-center justify-between">
          <span>Operations Feed</span>
          <span
            className={
              streamConnected
                ? 'text-emerald-400 font-medium'
                : 'text-amber-400 font-medium'
            }
          >
            {streamConnected ? 'Active' : 'Standby'}
          </span>
        </div>

        <button
          type="button"
          onClick={onBackToLanding}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md text-slate-200 gloss-secondary transition-all whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Overview</span>
        </button>
      </div>
    </aside>
  );
};
