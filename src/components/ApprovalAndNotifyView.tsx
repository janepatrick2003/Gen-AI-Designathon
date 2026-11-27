import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Mail,
  MessageSquare,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type {
  ApprovalRecord,
  FeedEvent,
  NotificationRecord,
  RecoveryOption,
} from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface ApprovalAndNotifyViewProps {
  event: FeedEvent;
  selectedOption: RecoveryOption | null;
  approvalRecord: ApprovalRecord | null;
  notifications: NotificationRecord[];
  onApprovePlan: (record: ApprovalRecord) => Promise<void>;
  onResendNotification: (notificationId: string) => Promise<void>;
  onBackToOptions: () => void;
}

export const ApprovalAndNotifyView: React.FC<ApprovalAndNotifyViewProps> = ({
  event,
  selectedOption,
  approvalRecord,
  notifications,
  onApprovePlan,
  onResendNotification,
  onBackToOptions,
}) => {
  const [controllerName, setControllerName] = useState('A. Mercer (Duty Operations Lead)');
  const [dispatchNote, setDispatchNote] = useState(
    'Verified runway/track capacity and standby crew coverage. Authorized once-only real traveler notifications.'
  );
  const [slotCleared, setSlotCleared] = useState(true);
  const [crewVerified, setCrewVerified] = useState(true);
  const [stationReady, setStationReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [channelFilter, setChannelFilter] = useState<'all' | 'SMS' | 'Push' | 'Email'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const allChecklistConfirmed = slotCleared && crewVerified && stationReady;
  const realUserCount = event.impactedPassengers.filter((p) => p.isRealUser).length;

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n) => {
      if (channelFilter !== 'all' && n.channel !== channelFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          n.passengerName.toLowerCase().includes(q) ||
          n.pnr.toLowerCase().includes(q) ||
          n.serviceCode.toLowerCase().includes(q) ||
          n.contact.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [notifications, channelFilter, searchQuery]);

  const realSentCount = notifications.filter((n) => n.isRealUser && n.sentOnce).length;
  const simulatedCount = notifications.filter((n) => !n.isRealUser).length;

  if (!selectedOption) {
    return (
      <HoloCard3D intensity="normal" className="p-12 text-center max-w-xl mx-auto mt-8">
        <h2 className="text-lg font-semibold text-white">
          No Recovery Plan Selected Yet
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          Select one of the generated recovery options for {event.id} before completing controller sign-off and dispatching traveler alerts.
        </p>
        <button
          type="button"
          onClick={onBackToOptions}
          className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium gloss-primary text-white rounded-md"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Choose Recovery Option</span>
        </button>
      </HoloCard3D>
    );
  }

  const handleConfirmApproval = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allChecklistConfirmed || !controllerName.trim() || isSubmitting) return;

    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    setIsSubmitting(true);
    try {
      await onApprovePlan({
        eventId: event.id,
        optionId: selectedOption.id,
        optionTitle: selectedOption.title,
        approvedBy: controllerName.trim(),
        approvedAt: `${nowTime} PST`,
        dispatchNote: dispatchNote.trim(),
        checklistConfirmed: {
          slotAndTrackCleared: slotCleared,
          crewLegalityVerified: crewVerified,
          gateAndPlatformReady: stationReady,
        },
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            04. Controller Approval & Real Traveler Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Authorize <span className="font-mono text-sky-300">{event.id}</span>. Verified real traveler contacts receive exactly one external message via Email, SMS, or Mobile Push, with duplicate sends automatically blocked.
          </p>
        </div>

        {!approvalRecord && (
          <button
            type="button"
            onClick={onBackToOptions}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium gloss-secondary rounded-md text-slate-200 transition-all whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Change Selected Plan</span>
          </button>
        )}
      </div>

      {/* Controller Approval Card */}
      {!approvalRecord ? (
        <HoloCard3D intensity="subtle" className="p-6">
          <form
            onSubmit={handleConfirmApproval}
            className="space-y-6"
          >
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <div className="text-xs text-slate-400">
                  Pending Controller Sign-Off · {selectedOption.label} ({selectedOption.strategyType})
                </div>
                <h2 className="mt-1 text-lg font-semibold text-white">
                  {selectedOption.title}
                </h2>
                <p className="mt-1 text-sm text-slate-300 max-w-3xl">
                  {selectedOption.summary}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 shrink-0 text-xs">
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Confidence</div>
                  <div className="mt-0.5 text-base font-mono font-semibold text-sky-300 tabular-nums">
                    {selectedOption.confidence.overall}%
                  </div>
                </div>
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Est. Cost</div>
                  <div className="mt-0.5 text-base font-mono font-semibold text-white tabular-nums">
                    ${selectedOption.tradeOffs.netCostUsd.toLocaleString()}
                  </div>
                </div>
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Avg Delay</div>
                  <div className="mt-0.5 text-base font-mono font-semibold text-white tabular-nums">
                    +{selectedOption.tradeOffs.avgDelayMin}m
                  </div>
                </div>
              </div>
            </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Required Pre-Dispatch Checklist */}
            <div className="lg:col-span-6 space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" />
                <span>Pre-Dispatch Operational Checklist</span>
              </h3>
              <p className="text-xs text-slate-400">
                All three operational clearances must be verified before traveler alerts are released.
              </p>

              <div className="space-y-2.5 pt-1">
                <label className="tile-3d flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={slotCleared}
                    onChange={(e) => setSlotCleared(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-black/40 text-sky-500 focus:ring-sky-400"
                  />
                  <div className="text-xs">
                    <div className="font-medium text-slate-100">
                      ATC Slot / Track Interlocking Clearance Confirmed
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Runway re-slot or alternate track routing authorized by dispatch desk.
                    </div>
                  </div>
                </label>

                <label className="tile-3d flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={crewVerified}
                    onChange={(e) => setCrewVerified(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-black/40 text-sky-500 focus:ring-sky-400"
                  />
                  <div className="text-xs">
                    <div className="font-medium text-slate-100">
                      Crew Duty Legality & Relief Pairing Verified
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Flight/rail crew duty buffers compliant ({selectedOption.tradeOffs.crewCompliancePct}% compliance).
                    </div>
                  </div>
                </label>

                <label className="tile-3d flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={stationReady}
                    onChange={(e) => setStationReady(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-white/25 bg-black/40 text-sky-500 focus:ring-sky-400"
                  />
                  <div className="text-xs">
                    <div className="font-medium text-slate-100">
                      Gate / Platform Agents & Special Assistance Teams Briefed
                    </div>
                    <div className="text-slate-400 mt-0.5">
                      Confirm ground staff readiness prior to broadcasting gate or transfer instructions.
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Right: Sign-off Metadata & Submit */}
            <div className="lg:col-span-6 space-y-4">
              <div>
                <label
                  htmlFor="controller-name"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Authorizing Duty Controller
                </label>
                <input
                  id="controller-name"
                  type="text"
                  value={controllerName}
                  onChange={(e) => setControllerName(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm bg-black/35 border border-white/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div>
                <label
                  htmlFor="dispatch-note"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Dispatch Audit Note
                </label>
                <textarea
                  id="dispatch-note"
                  rows={3}
                  value={dispatchNote}
                  onChange={(e) => setDispatchNote(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-black/35 border border-white/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="pt-2 flex items-center justify-between gap-4">
                <div className="text-xs text-slate-400">
                  {allChecklistConfirmed
                    ? `${realUserCount} real traveler contact(s) will be messaged once; ${event.impactedPassengers.length - realUserCount} roster entry(ies) simulated.`
                    : 'Check all 3 operational clearances to unlock dispatch.'}
                </div>

                <button
                  type="submit"
                  disabled={!allChecklistConfirmed || !controllerName.trim() || isSubmitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium gloss-primary text-white rounded-md disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{isSubmitting ? 'Dispatching...' : 'Approve & Send Notifications'}</span>
                </button>
              </div>
              </div>
            </div>
          </form>
        </HoloCard3D>
      ) : (
        <>
          {/* Approved Plan Receipt */}
          <HoloCard3D intensity="normal" className="p-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-semibold text-white">
                    Recovery Plan Approved & Recorded — {approvalRecord.optionTitle}
                  </div>
                  <div className="mt-1 text-xs text-slate-300">
                    Authorized by{' '}
                    <span className="font-medium text-white">{approvalRecord.approvedBy}</span> at{' '}
                    <span className="font-mono tabular-nums text-sky-300">{approvalRecord.approvedAt}</span>
                    {approvalRecord.dispatchNote ? ` · "${approvalRecord.dispatchNote}"` : ''}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 text-xs shrink-0">
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Real Sent Once</div>
                  <div className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {realSentCount}
                  </div>
                </div>
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Roster Simulated</div>
                  <div className="font-mono font-semibold text-slate-300 tabular-nums">
                    {simulatedCount}
                  </div>
                </div>
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Total Records</div>
                  <div className="font-mono font-semibold text-white tabular-nums">
                    {notifications.length}
                  </div>
                </div>
              </div>
            </div>
          </HoloCard3D>

          {/* Traveler Notifications Console */}
          <HoloCard3D intensity="subtle" className="overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-sm font-semibold text-white">
                  Traveler Notification Delivery Log
                </h2>

                <div className="inline-flex items-center p-1 bg-black/35 border border-white/10 rounded-md">
                  {(['all', 'SMS', 'Push', 'Email'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannelFilter(ch)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        channelFilter === ch
                          ? 'bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {ch === 'all' ? 'All Channels' : ch}
                    </button>
                  ))}
                </div>
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search PNR, traveler, or contact..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-black/35 border border-white/10 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-black/25 text-xs font-medium text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">PNR & Traveler</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Channel & Contact</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Segment</th>
                    <th className="py-2.5 px-3">Message Content</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Delivery State</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Send-Once Guard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06] text-sm">
                  {filteredNotifications.map((item) => {
                    const lockedOnce = Boolean(item.isRealUser && item.sentOnce);
                    return (
                      <tr key={item.id} className="hover:bg-white/[0.04] transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-xs text-slate-100">
                            {item.passengerName}
                          </div>
                          <div className="font-mono text-xs text-sky-300">
                            {item.pnr} · {item.serviceCode}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 text-xs text-slate-200">
                            {item.channel === 'SMS' ? (
                              <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                            ) : item.channel === 'Push' ? (
                              <Smartphone className="w-3.5 h-3.5 text-sky-400" />
                            ) : (
                              <Mail className="w-3.5 h-3.5 text-sky-400" />
                            )}
                            <span>{item.channel}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400">
                            {item.contact}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-xs font-medium text-slate-200 whitespace-nowrap">
                          {item.segment}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-300 max-w-md">
                          {item.messagePreview}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              item.status === 'Delivered'
                                ? 'text-emerald-400'
                                : item.status === 'Simulated'
                                ? 'text-slate-400'
                                : item.status === 'Failed / Config Required'
                                ? 'text-amber-400'
                                : 'text-sky-300'
                            }`}
                          >
                            {item.status}
                          </span>
                          <div className="text-[11px] text-slate-400">
                            {item.deliveryDetail || item.timestamp}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {lockedOnce ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
                              <Lock className="w-3 h-3" />
                              <span>Sent Once</span>
                            </span>
                          ) : item.isRealUser ? (
                            <button
                              type="button"
                              onClick={() => onResendNotification(item.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium gloss-secondary rounded text-slate-200 transition-all"
                            >
                              <RotateCw className="w-3 h-3" />
                              <span>Retry Send</span>
                            </button>
                          ) : (
                            <span className="text-xs text-slate-500">Roster Only</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </HoloCard3D>
        </>
      )}
    </div>
  );
};
