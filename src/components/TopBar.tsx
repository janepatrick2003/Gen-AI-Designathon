import React from 'react';
import type { FeedEvent, WorkflowStage } from '../types/operations';

interface TopBarProps {
  activeStage: WorkflowStage;
  selectedEvent: FeedEvent | null;
  isApproved: boolean;
}

const STAGE_LABELS: Record<WorkflowStage, string> = {
  feed: 'Feed & Simulator',
  impact: 'Impacted Operations',
  recovery: 'Recovery Options',
  approval: 'Approval & Alerts',
  voice: 'Voice Rebooking Desk',
  vision: 'Vision Crowd Routing',
  work_orders: 'Automated Work Orders',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeStage,
  selectedEvent,
  isApproved,
}) => {
  return (
    <header className="h-14 px-6 bg-[#F7FAFF]/85 backdrop-blur-xl border-b border-[#B9C9E2]/50 flex items-center justify-between gap-8 shrink-0">
      <div className="flex items-center gap-2 text-sm min-w-0 truncate">
        <span className="text-slate-500 whitespace-nowrap shrink-0">BackOnTrack</span>
        <span className="text-slate-500 shrink-0">/</span>
        <span className="text-slate-50 font-medium whitespace-nowrap shrink-0">
          {STAGE_LABELS[activeStage]}
        </span>
        {selectedEvent && (
          <>
            <span className="text-slate-500 shrink-0">/</span>
            <span className="font-mono text-xs font-medium text-[#0A8FAA] whitespace-nowrap shrink-0">
              {selectedEvent.id}
            </span>
            <span className="text-slate-500 hidden sm:inline shrink-0">·</span>
            <span className="text-slate-300 truncate hidden sm:inline">
              {selectedEvent.location}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-4 shrink-0">
        {selectedEvent && (
          <span className="text-xs text-slate-400 whitespace-nowrap hidden md:inline">
            Lifecycle:{' '}
            <strong className="font-medium text-slate-100">{selectedEvent.lifecycle}</strong>
          </span>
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
