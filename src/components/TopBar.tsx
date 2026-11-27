import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { FeedEvent, WorkflowStage } from '../types/operations';

interface TopBarProps {
  activeStage: WorkflowStage;
  selectedEvent: FeedEvent;
  hasSelectedOption: boolean;
  isApproved: boolean;
  onAdvanceStage: () => void;
}

const STAGE_LABELS: Record<WorkflowStage, string> = {
  feed: 'Feed & Simulator',
  impact: 'Impacted Operations',
  recovery: 'Recovery Options',
  approval: 'Approval & Notifications',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeStage,
  selectedEvent,
  hasSelectedOption,
  isApproved,
  onAdvanceStage,
}) => {
  const getPrimaryActionLabel = (): string | null => {
    if (activeStage === 'feed') return 'Inspect Impacted Operations';
    if (activeStage === 'impact') return 'Generate Recovery Options';
    if (activeStage === 'recovery') {
      return hasSelectedOption ? 'Proceed to Controller Approval' : 'Select a Plan to Approve';
    }
    return null;
  };

  const actionLabel = getPrimaryActionLabel();

  return (
    <header className="h-14 px-6 bg-[#080D1A]/75 backdrop-blur-xl border-b border-white/10 flex items-center justify-between gap-8 shrink-0">
      <div className="flex items-center gap-2 text-sm min-w-0 truncate">
        <span className="text-slate-400 whitespace-nowrap shrink-0">Operations</span>
        <span className="text-slate-600 shrink-0">/</span>
        <span className="text-slate-300 whitespace-nowrap shrink-0">
          {STAGE_LABELS[activeStage]}
        </span>
        <span className="text-slate-600 shrink-0">/</span>
        <span className="font-mono text-xs font-medium text-sky-300 whitespace-nowrap shrink-0">
          {selectedEvent.id}
        </span>
        <span className="text-slate-500 hidden sm:inline shrink-0">·</span>
        <span className="text-slate-200 font-medium truncate hidden sm:inline">
          {selectedEvent.location}
        </span>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <span className="text-xs text-slate-400 whitespace-nowrap hidden md:inline">
          Status:{' '}
          <strong className="font-medium text-slate-100">{selectedEvent.lifecycle}</strong>
        </span>

        {actionLabel && (
          <button
            type="button"
            onClick={onAdvanceStage}
            disabled={activeStage === 'recovery' && !hasSelectedOption}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md gloss-primary text-white disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}

        {activeStage === 'approval' && isApproved && (
          <span className="text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
            Plan Dispatched & Alerts Active
          </span>
        )}
      </div>
    </header>
  );
};
