import React, { useMemo, useState } from 'react';
import { ArrowRight, Plane, Plus, Search, TrainFront, UserCheck } from 'lucide-react';
import type { FeedEvent, NewRealPassengerPayload } from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface ImpactAnalysisViewProps {
  event: FeedEvent;
  onAddRealPassenger: (payload: NewRealPassengerPayload) => Promise<void>;
  onProceedToRecovery: () => void;
}

type ImpactTab = 'services' | 'passengers' | 'crew';

export const ImpactAnalysisView: React.FC<ImpactAnalysisViewProps> = ({
  event,
  onAddRealPassenger,
  onProceedToRecovery,
}) => {
  const [activeTab, setActiveTab] = useState<ImpactTab>('services');
  const [modeFilter, setModeFilter] = useState<'all' | 'Flight' | 'Rail'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [showAddForm, setShowAddForm] = useState(false);
  const [paxError, setPaxError] = useState<string | null>(null);
  const [paxName, setPaxName] = useState('');
  const [paxPnr, setPaxPnr] = useState('');
  const [paxChannel, setPaxChannel] = useState<'Email' | 'SMS' | 'WhatsApp' | 'Push'>('Email');
  const [paxContact, setPaxContact] = useState('');
  const [paxServiceCode, setPaxServiceCode] = useState(
    event.impactedServices[0]?.code ?? 'MD 418'
  );
  const [paxSaving, setPaxSaving] = useState(false);

  const totalPassengers = useMemo(
    () => event.impactedServices.reduce((sum, s) => sum + s.passengersCount, 0),
    [event.impactedServices]
  );

  const totalTightConnections = useMemo(
    () => event.impactedServices.reduce((sum, s) => sum + s.tightConnections, 0),
    [event.impactedServices]
  );

  const crewAtRiskCount = useMemo(
    () => event.impactedCrew.filter((c) => c.legalityStatus !== 'Legal').length,
    [event.impactedCrew]
  );

  const realTravelersCount = useMemo(
    () => event.impactedPassengers.filter((p) => p.isRealUser).length,
    [event.impactedPassengers]
  );

  const filteredServices = useMemo(() => {
    return event.impactedServices.filter((s) => {
      if (modeFilter !== 'all' && s.mode !== modeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          s.code.toLowerCase().includes(q) ||
          s.route.toLowerCase().includes(q) ||
          s.assetId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [event.impactedServices, modeFilter, searchQuery]);

  const filteredPassengers = useMemo(() => {
    return event.impactedPassengers.filter((p) => {
      if (modeFilter !== 'all' && p.mode !== modeFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.pnr.toLowerCase().includes(q) ||
          p.serviceCode.toLowerCase().includes(q) ||
          p.contact.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [event.impactedPassengers, modeFilter, searchQuery]);

  const filteredCrew = useMemo(() => {
    return event.impactedCrew.filter((c) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          c.name.toLowerCase().includes(q) ||
          c.employeeId.toLowerCase().includes(q) ||
          c.assignedService.toLowerCase().includes(q) ||
          c.role.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [event.impactedCrew, searchQuery]);

  const resetFilters = () => {
    setModeFilter('all');
    setSearchQuery('');
  };

  const handleSaveRealTraveler = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paxName.trim() || !paxPnr.trim() || !paxContact.trim() || paxSaving) return;

    const matchedSrv = event.impactedServices.find((s) => s.code === paxServiceCode);
    setPaxSaving(true);
    setPaxError(null);
    try {
      await onAddRealPassenger({
        name: paxName.trim(),
        pnr: paxPnr.trim().toUpperCase(),
        serviceCode: paxServiceCode,
        mode: matchedSrv?.mode ?? 'Flight',
        tier: 'Executive',
        connectionRisk: 'Missed (<20m)',
        preferredChannel: paxChannel,
        contact: paxContact.trim(),
      });
      setPaxName('');
      setPaxPnr('');
      setPaxContact('');
      setShowAddForm(false);
    } catch (err) {
      // Previously the form cleared and closed even when the server rejected the traveler.
      setPaxError(err instanceof Error ? err.message : 'Could not save the traveler.');
    } finally {
      setPaxSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Title & Action */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
            02. Operational Impact Breakdown
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Affected flights, rail consists, traveler manifests, and crew duty-time exposure linked to{' '}
            <span className="font-mono text-sky-300">{event.id}</span> ({event.location}).
          </p>
        </div>

        <button
          type="button"
          onClick={onProceedToRecovery}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium gloss-primary text-white rounded-md transition-all whitespace-nowrap shrink-0"
        >
          <span>Proceed to Recovery Options</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* 4-Column Floating 3D KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <HoloCard3D intensity="normal" className="p-4 h-full">
          <div className="text-xs font-medium text-slate-400">Impacted Flights & Trains</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-50 tabular-nums">
            {event.impactedServices.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {event.impactedServices.filter((s) => s.mode === 'Flight').length} Flights ·{' '}
            {event.impactedServices.filter((s) => s.mode === 'Rail').length} Rail
          </div>
        </HoloCard3D>

        <HoloCard3D intensity="normal" className="p-4 h-full">
          <div className="text-xs font-medium text-slate-400">Total Travelers Affected</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-slate-50 tabular-nums">
            {totalPassengers.toLocaleString()}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            {realTravelersCount} Verified Real Contacts
          </div>
        </HoloCard3D>

        <HoloCard3D intensity="normal" className="p-4 h-full">
          <div className="text-xs font-medium text-slate-400">At-Risk Connections</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-amber-400 tabular-nums">
            {totalTightConnections}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Transfer window under 40 min
          </div>
        </HoloCard3D>

        <HoloCard3D intensity="normal" className="p-4 h-full">
          <div className="text-xs font-medium text-slate-400">Crew Duty Exposure</div>
          <div className="mt-1.5 text-2xl font-mono font-semibold text-rose-400 tabular-nums">
            {crewAtRiskCount} / {event.impactedCrew.length}
          </div>
          <div className="mt-1 text-xs text-slate-400">
            Crew approaching FDP / HOS limit
          </div>
        </HoloCard3D>
      </div>

      {/* Tabs + Filters */}
      <HoloCard3D intensity="subtle" className="overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-50/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 bg-white/35 border border-slate-50/10 rounded-md">
              {(
                [
                  { id: 'services', label: `Services (${event.impactedServices.length})` },
                  { id: 'passengers', label: `Travelers (${event.impactedPassengers.length})` },
                  { id: 'crew', label: `Crew (${event.impactedCrew.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    activeTab === tab.id
                      ? 'bg-slate-50/15 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'text-slate-400 hover:text-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab !== 'crew' && (
              <div className="inline-flex items-center p-1 bg-white/35 border border-slate-50/10 rounded-md">
                {(['all', 'Flight', 'Rail'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setModeFilter(m)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      modeFilter === m
                        ? 'bg-slate-50/15 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                        : 'text-slate-400 hover:text-slate-50'
                    }`}
                  >
                    {m === 'all' ? 'All Modes' : m === 'Flight' ? 'Flights' : 'Rail'}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'passengers' && (
              <button
                type="button"
                onClick={() => setShowAddForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium gloss-secondary text-sky-300 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Real Traveler</span>
              </button>
            )}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`Search ${activeTab}...`}
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/35 border border-slate-50/10 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>
        </div>

        {/* Add Real Traveler Form (triggers real one-time send upon approval) */}
        {activeTab === 'passengers' && showAddForm && (
          <form
            onSubmit={handleSaveRealTraveler}
            className="p-4 border-b border-slate-50/10 bg-white/30 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-50 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-400" />
                <span>
                  Add Real Traveler Contact (Receives Real Notification Once Upon Approval)
                </span>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                type="text"
                required
                value={paxName}
                onChange={(e) => setPaxName(e.target.value)}
                placeholder="Full Name"
                className="px-3 py-1.5 text-xs bg-white/40 border border-slate-50/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <input
                type="text"
                required
                value={paxPnr}
                onChange={(e) => setPaxPnr(e.target.value)}
                placeholder="PNR (e.g. X9K2LP)"
                className="px-3 py-1.5 text-xs font-mono bg-white/40 border border-slate-50/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <select
                value={paxServiceCode}
                onChange={(e) => setPaxServiceCode(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                {event.impactedServices.map((s) => (
                  <option key={s.id} value={s.code} className="bg-slate-900">
                    {s.code} ({s.mode})
                  </option>
                ))}
              </select>
              <select
                value={paxChannel}
                onChange={(e) => setPaxChannel(e.target.value as 'Email' | 'SMS' | 'WhatsApp' | 'Push')}
                className="px-3 py-1.5 text-xs bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                <option value="Email" className="bg-slate-900">Email Notification</option>
                <option value="SMS" className="bg-slate-900">SMS Alert</option>
                <option value="WhatsApp" className="bg-slate-900">WhatsApp Message</option>
                <option value="Push" className="bg-slate-900">Mobile Push Alert</option>
              </select>
              <input
                type="text"
                required
                value={paxContact}
                onChange={(e) => setPaxContact(e.target.value)}
                placeholder={
                  paxChannel === 'Email'
                    ? 'traveler@domain.com'
                    : paxChannel === 'SMS' || paxChannel === 'WhatsApp'
                    ? '+15551234567'
                    : 'device-token-id'
                }
                className="px-3 py-1.5 text-xs bg-white/40 border border-slate-50/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <button
                type="submit"
                disabled={paxSaving}
                className="px-3 py-1.5 text-xs font-medium gloss-primary text-white rounded-md whitespace-nowrap"
              >
                {paxSaving ? 'Saving...' : 'Save Real Contact'}
              </button>
            </div>
            {paxError && (
              <div role="alert" className="text-xs text-rose-400">
                {paxError}
              </div>
            )}
          </form>
        )}

        {/* Tab 1: Impacted Flights & Rail Services */}
        {activeTab === 'services' && (
          <div className="overflow-x-auto">
            {filteredServices.length === 0 ? (
              <EmptyTableState onReset={resetFilters} label="services" />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-50/10 bg-white/25 text-xs font-medium text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">Service</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Mode</th>
                    <th className="py-2.5 px-3">Route & Assigned Asset</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">ETD</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Proj. Delay</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Travelers</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Tight Conn.</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Crew Window</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50/[0.06] text-sm">
                  {filteredServices.map((srv) => (
                    <tr key={srv.id} className="hover:bg-slate-50/[0.04] transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-sky-300 whitespace-nowrap">
                        {srv.code}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                          {srv.mode === 'Flight' ? (
                            <Plane className="w-3.5 h-3.5 text-sky-400" />
                          ) : (
                            <TrainFront className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          <span>{srv.mode}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-xs font-medium text-slate-100">{srv.route}</div>
                        <div className="text-xs font-mono text-slate-400">{srv.assetId}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            srv.status === 'Grounded'
                              ? 'text-rose-400'
                              : srv.status === 'Reroute Required' || srv.status === 'Held'
                              ? 'text-amber-400'
                              : 'text-slate-300'
                          }
                        >
                          {srv.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
                        {srv.scheduledDep}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold text-rose-400 tabular-nums whitespace-nowrap">
                        +{srv.projectedDelayMin} min
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-slate-100 tabular-nums whitespace-nowrap">
                        {srv.passengersCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-amber-400 tabular-nums whitespace-nowrap">
                        {srv.tightConnections}
                      </td>
                      <td className="py-2.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            srv.crewStatus === 'Timeout Risk'
                              ? 'text-rose-400'
                              : srv.crewStatus === 'Margin Tight'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {srv.crewStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 2: Impacted Passengers */}
        {activeTab === 'passengers' && (
          <div className="overflow-x-auto">
            {filteredPassengers.length === 0 ? (
              <EmptyTableState onReset={resetFilters} label="passengers" />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-50/10 bg-white/25 text-xs font-medium text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">PNR</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Traveler & Record Type</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Service</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Connection Exposure</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Notify Channel</th>
                    <th className="py-2.5 px-4">Recommended Protection</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50/[0.06] text-sm">
                  {filteredPassengers.map((pax) => (
                    <tr key={pax.id} className="hover:bg-slate-50/[0.04] transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-sky-300 whitespace-nowrap">
                        {pax.pnr}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-100">{pax.name}</div>
                        <div className="text-xs text-slate-400">
                          {pax.tier} ·{' '}
                          <span className={pax.isRealUser ? 'text-emerald-400 font-medium' : 'text-slate-500'}>
                            {pax.isRealUser ? 'Real Contact (Send Once)' : 'Roster Simulation'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                        {pax.serviceCode} · {pax.mode}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            pax.connectionRisk.startsWith('Missed')
                              ? 'text-rose-400'
                              : pax.connectionRisk.startsWith('Tight')
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {pax.connectionRisk}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-300 whitespace-nowrap">
                        {pax.preferredChannel} · <span className="font-mono text-slate-400">{pax.contact}</span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-300 min-w-[240px]">
                        {pax.recommendedAction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* Tab 3: Impacted Crew */}
        {activeTab === 'crew' && (
          <div className="overflow-x-auto">
            {filteredCrew.length === 0 ? (
              <EmptyTableState onReset={resetFilters} label="crew members" />
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-50/10 bg-white/25 text-xs font-medium text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">Crew ID</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Name & Role</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Assigned Service</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Base</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Duty Remaining</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Legality Status</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Reserve / Standby</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50/[0.06] text-sm">
                  {filteredCrew.map((crew) => (
                    <tr key={crew.id} className="hover:bg-slate-50/[0.04] transition-colors">
                      <td className="py-2.5 px-4 font-mono text-xs font-semibold text-sky-300 whitespace-nowrap">
                        {crew.employeeId}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="text-xs font-medium text-slate-100">{crew.name}</div>
                        <div className="text-xs text-slate-400">{crew.role}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-300 whitespace-nowrap">
                        {crew.assignedService}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                        {crew.baseLocation}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs font-medium text-slate-100 tabular-nums whitespace-nowrap">
                        {crew.dutyRemainingMin} min
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium whitespace-nowrap">
                        <span
                          className={
                            crew.legalityStatus === 'Exceeds Limit'
                              ? 'text-rose-400'
                              : crew.legalityStatus === 'At Risk'
                              ? 'text-amber-400'
                              : 'text-emerald-400'
                          }
                        >
                          {crew.legalityStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-300 whitespace-nowrap">
                        {crew.standbyAvailable ? 'Standby Pair Ready at Base' : 'No Local Relief Required'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </HoloCard3D>
    </div>
  );
};

const EmptyTableState: React.FC<{ onReset: () => void; label: string }> = ({
  onReset,
  label,
}) => (
  <div className="p-10 text-center">
    <p className="text-sm font-medium text-slate-200">
      No impacted {label} match your current search.
    </p>
    <button
      type="button"
      onClick={onReset}
      className="mt-3 px-4 py-2 text-xs font-medium gloss-secondary text-slate-50 rounded-md"
    >
      Clear Search & Filters
    </button>
  </div>
);
