import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Plus,
  Wrench,
} from 'lucide-react';
import type { FeedEvent, WorkOrderRecord } from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface WorkOrdersViewProps {
  event: FeedEvent;
  onGenerateWorkOrder: (eventId: string, subsystemFocus: string) => void;
  onUpdateWorkOrderStatus: (
    workOrderId: string,
    status: WorkOrderRecord['status']
  ) => Promise<void>;
  isGenerating: boolean;
  streamConnected: boolean;
}

const SUBSYSTEM_OPTIONS = [
  'Traction Substation & Catenary',
  'Aircraft Green/Yellow Hydraulic System',
  'Bogie Axle Bearing Assembly',
  'Airfield De-Icing & Switch Heating',
  'Gate Jetbridge & Power Unit',
] as const;

export const WorkOrdersView: React.FC<WorkOrdersViewProps> = ({
  event,
  onGenerateWorkOrder,
  onUpdateWorkOrderStatus,
  isGenerating,
  streamConnected,
}) => {
  const [subsystemFocus, setSubsystemFocus] = useState<string>(SUBSYSTEM_OPTIONS[0]);
  const workOrders: WorkOrderRecord[] = event.workOrders ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            07. Automated Work Orders & Repair Windows
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Maintenance work orders generated automatically upon threshold breaches, complete with repair-window estimates, parts kits, and live field status tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Subsystem Focus"
            value={subsystemFocus}
            onChange={(e) => setSubsystemFocus(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
          >
            {SUBSYSTEM_OPTIONS.map((sub) => (
              <option key={sub} value={sub} className="bg-slate-900">
                {sub}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!streamConnected || isGenerating}
            onClick={() => onGenerateWorkOrder(event.id, subsystemFocus)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold gloss-primary text-white rounded-md disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isGenerating ? 'Dispatching Ticket...' : 'Create Automated Work Order'}</span>
          </button>
        </div>
      </div>

      {workOrders.length === 0 ? (
        <HoloCard3D intensity="subtle" className="p-10 text-center space-y-2">
          <Wrench className="w-7 h-7 text-slate-500 mx-auto" />
          <div className="text-sm font-medium text-slate-200">
            No Work Orders Linked to {event.id}
          </div>
          <p className="text-xs text-slate-400">
            Select a subsystem above and create an automated work order to dispatch a maintenance ticket with a repair-window estimate.
          </p>
        </HoloCard3D>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {workOrders.map((wo) => (
            <HoloCard3D key={wo.id} className="p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="font-mono font-semibold text-sky-300">{wo.id}</span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-semibold ${
                          wo.priority.startsWith('P1') ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      >
                        {wo.priority}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-slate-50 leading-snug">
                      {wo.title}
                    </h2>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {wo.subsystem} · Asset {wo.assetId}
                    </div>
                  </div>

                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      wo.status === 'Completed'
                        ? 'text-emerald-400'
                        : wo.status === 'In Progress'
                        ? 'text-sky-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {wo.status}
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{wo.description}</p>

                <div className="tile-3d grid grid-cols-2 gap-3 p-3 rounded-lg text-xs">
                  <div>
                    <div className="text-slate-400 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-sky-400" />
                      <span>Repair Window Estimate</span>
                    </div>
                    <div className="mt-0.5 font-mono font-semibold text-slate-50">
                      {wo.repairWindowLabel}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Assigned Field Crew</div>
                    <div className="mt-0.5 font-medium text-slate-100">{wo.assignedCrew}</div>
                  </div>
                </div>

                <div className="text-xs">
                  <div className="text-slate-400 mb-1.5">Required Parts & Tooling</div>
                  <div className="flex flex-wrap gap-2">
                    {wo.partsRequired.map((part) => (
                      <span
                        key={part}
                        className="px-2.5 py-1 rounded bg-slate-50/[0.06] border border-slate-50/10 text-[11px] text-slate-200 font-mono"
                      >
                        {part}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-50/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400 font-mono">
                  Created {wo.createdAt}
                </span>
                <div className="flex items-center gap-2">
                  {(['Dispatched', 'In Progress', 'Completed'] as const).map((statusOption) => (
                    <button
                      key={statusOption}
                      type="button"
                      disabled={wo.status === statusOption}
                      onClick={() => onUpdateWorkOrderStatus(wo.id, statusOption)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded transition-colors ${
                        wo.status === statusOption
                          ? 'gloss-primary text-white'
                          : 'gloss-secondary text-slate-300 hover:text-slate-50'
                      }`}
                    >
                      {statusOption === 'Completed' && <CheckCircle2 className="w-3 h-3" />}
                      <span>{statusOption}</span>
                    </button>
                  ))}
                </div>
              </div>
            </HoloCard3D>
          ))}
        </div>
      )}
    </div>
  );
};
