import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CloudLightning,
  Gauge,
  Search,
  Sliders,
  Wrench,
} from 'lucide-react';
import type {
  FeedEvent,
  FeedSourceType,
  WeatherTelemetryParams,
} from '../types/operations';
import { HoloCard3D } from './HoloCard3D';
import { WeatherConditionVisualizer } from './WeatherConditionVisualizer';

interface FeedDetectionViewProps {
  events: FeedEvent[];
  selectedEvent: FeedEvent | null;
  stationParams: WeatherTelemetryParams;
  onSelectEvent: (id: string) => void;
  onSimulateFromParams: (
    source: FeedSourceType,
    params: WeatherTelemetryParams
  ) => void;
  onProceedToImpact: () => void;
  isSimulating: boolean;
  simulationNotice: string | null;
  streamConnected: boolean;
}

const HUB_OPTIONS: { code: WeatherTelemetryParams['hubCode']; label: string }[] = [
  { code: 'DEN', label: 'DEN · Denver Hub & Rail' },
  { code: 'EWR', label: 'EWR · Newark & NEC Rail' },
  { code: 'ORD', label: 'ORD · Chicago O’Hare' },
  { code: 'SEA', label: 'SEA · Seattle-Tacoma' },
  { code: 'BOS', label: 'BOS · Boston & Route 128' },
];

export const FeedDetectionView: React.FC<FeedDetectionViewProps> = ({
  events,
  selectedEvent,
  stationParams,
  onSelectEvent,
  onSimulateFromParams,
  onProceedToImpact,
  isSimulating,
  simulationNotice,
  streamConnected,
}) => {
  const [sourceFilter, setSourceFilter] = useState<'all' | FeedSourceType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [simMode, setSimMode] = useState<FeedSourceType>('weather');
  const [draftParams, setDraftParams] = useState<WeatherTelemetryParams>(stationParams);
  // The view mounts before the station telemetry is fetched, so the sliders showed the built-in
  // defaults instead of the live station values; follow the station whenever it changes.
  useEffect(() => {
    setDraftParams(stationParams);
  }, [stationParams]);

  const updateParam = <K extends keyof WeatherTelemetryParams>(
    key: K,
    value: WeatherTelemetryParams[K]
  ) => {
    setDraftParams((prev) => ({ ...prev, [key]: value }));
  };

  const applyPreset = (
    preset: 'microburst' | 'freezing_fog' | 'catenary_fault' | 'hydraulic_decay' | 'nominal'
  ) => {
    if (preset === 'microburst') {
      setSimMode('weather');
      setDraftParams((prev) => ({
        ...prev,
        hubCode: 'DEN',
        crosswindKt: 58,
        windShearKt: 29,
        rvrFt: 1600,
        icingMm: 2.5,
        temperatureC: 1,
        catenaryVoltageKv: 24.8,
        hydraulicPsi: 3020,
        bearingTempC: 60,
      }));
    } else if (preset === 'freezing_fog') {
      setSimMode('weather');
      setDraftParams((prev) => ({
        ...prev,
        hubCode: 'SEA',
        crosswindKt: 24,
        windShearKt: 11,
        rvrFt: 550,
        icingMm: 7.4,
        temperatureC: -4,
        catenaryVoltageKv: 24.6,
        hydraulicPsi: 3000,
        bearingTempC: 58,
      }));
    } else if (preset === 'catenary_fault') {
      setSimMode('asset_health');
      setDraftParams((prev) => ({
        ...prev,
        hubCode: 'EWR',
        crosswindKt: 19,
        windShearKt: 7,
        rvrFt: 4800,
        icingMm: 1.2,
        temperatureC: 2,
        catenaryVoltageKv: 4.5,
        hydraulicPsi: 3040,
        bearingTempC: 74,
      }));
    } else if (preset === 'hydraulic_decay') {
      setSimMode('asset_health');
      setDraftParams((prev) => ({
        ...prev,
        hubCode: 'ORD',
        crosswindKt: 21,
        windShearKt: 8,
        rvrFt: 5200,
        icingMm: 0.2,
        temperatureC: 6,
        catenaryVoltageKv: 25.0,
        hydraulicPsi: 2290,
        bearingTempC: 109,
      }));
    } else {
      setDraftParams((prev) => ({
        ...prev,
        crosswindKt: 16,
        windShearKt: 5,
        rvrFt: 5500,
        icingMm: 0,
        temperatureC: 14,
        catenaryVoltageKv: 25.0,
        hydraulicPsi: 3050,
        bearingTempC: 55,
      }));
    }
  };

  const weatherBreached =
    draftParams.crosswindKt > 35 ||
    draftParams.windShearKt > 15 ||
    draftParams.rvrFt < 2400 ||
    draftParams.icingMm > 4;

  const assetBreached =
    draftParams.catenaryVoltageKv < 21 ||
    draftParams.hydraulicPsi < 2800 ||
    draftParams.bearingTempC > 85;

  const anyBreached = simMode === 'weather' ? weatherBreached : assetBreached;

  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      if (sourceFilter !== 'all' && evt.source !== sourceFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          evt.id.toLowerCase().includes(q) ||
          evt.title.toLowerCase().includes(q) ||
          evt.location.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [events, sourceFilter, searchQuery]);

  const totalPax = selectedEvent
    ? selectedEvent.impactedServices.reduce((sum, s) => sum + s.passengersCount, 0)
    : 0;
  const totalServices = selectedEvent ? selectedEvent.impactedServices.length : 0;
  const crewAtRisk = selectedEvent
    ? selectedEvent.impactedCrew.filter((c) => c.legalityStatus !== 'Legal').length
    : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
          01. Telemetry Parameter Simulator & Disruption Feed
        </h1>
        <p className="mt-1 text-sm text-slate-400 max-w-2xl">
          Adjust weather or asset-health sliders to preview dynamic corridor conditions and dispatch autonomous disruption recovery agents.
        </p>
      </div>

      {/* Interactive Weather & Telemetry Parameter Simulator */}
      <HoloCard3D intensity="subtle" className="p-5 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-50/10">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-50">
              <Sliders className="w-4 h-4 text-sky-400" />
              <span>Telemetry Parameter Simulator</span>
            </span>

            <div className="inline-flex items-center p-1 bg-white/35 border border-slate-50/10 rounded-md">
              <button
                type="button"
                onClick={() => setSimMode('weather')}
                className={`px-3 py-1 text-xs font-medium rounded transition-all whitespace-nowrap ${
                  simMode === 'weather'
                    ? 'gloss-primary text-white'
                    : 'text-slate-300 hover:text-slate-50'
                }`}
              >
                Weather Parameters
              </button>
              <button
                type="button"
                onClick={() => setSimMode('asset_health')}
                className={`px-3 py-1 text-xs font-medium rounded transition-all whitespace-nowrap ${
                  simMode === 'asset_health'
                    ? 'gloss-primary text-white'
                    : 'text-slate-300 hover:text-slate-50'
                }`}
              >
                Asset-Health Parameters
              </button>
            </div>

            <select
              aria-label="Target Hub"
              value={draftParams.hubCode}
              onChange={(e) =>
                updateParam(
                  'hubCode',
                  e.target.value as WeatherTelemetryParams['hubCode']
                )
              }
              className="px-3 py-1.5 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
            >
              {HUB_OPTIONS.map((hub) => (
                <option key={hub.code} value={hub.code} className="bg-slate-900">
                  {hub.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => applyPreset('microburst')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-200 gloss-secondary whitespace-nowrap"
            >
              Crosswind Microburst
            </button>
            <button
              type="button"
              onClick={() => applyPreset('freezing_fog')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-200 gloss-secondary whitespace-nowrap"
            >
              Zero-Vis Freezing Fog
            </button>
            <button
              type="button"
              onClick={() => applyPreset('catenary_fault')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-200 gloss-secondary whitespace-nowrap"
            >
              Catenary Fault
            </button>
            <button
              type="button"
              onClick={() => applyPreset('hydraulic_decay')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-200 gloss-secondary whitespace-nowrap"
            >
              Hydraulic & Bearing
            </button>
            <button
              type="button"
              onClick={() => applyPreset('nominal')}
              className="px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-300 gloss-secondary whitespace-nowrap"
            >
              Nominal Clear
            </button>
          </div>
        </div>

        {/* Live 3D Floating Weather / Asset Condition Card */}
        <WeatherConditionVisualizer simMode={simMode} params={draftParams} />

        {/* Parameter Sliders in 3D Floating Tiles */}
        {simMode === 'weather' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-5">
            <ParameterSlider
              label="Crosswind Speed"
              valueDisplay={`${draftParams.crosswindKt} kt`}
              limitText="Limit: 35 kt"
              breached={draftParams.crosswindKt > 35}
              min={5}
              max={75}
              step={1}
              value={draftParams.crosswindKt}
              onChange={(v) => updateParam('crosswindKt', v)}
            />
            <ParameterSlider
              label="Wind Shear Loss"
              valueDisplay={`-${draftParams.windShearKt} kt`}
              limitText="Limit: 15 kt"
              breached={draftParams.windShearKt > 15}
              min={0}
              max={40}
              step={1}
              value={draftParams.windShearKt}
              onChange={(v) => updateParam('windShearKt', v)}
            />
            <ParameterSlider
              label="Runway Visual Range"
              valueDisplay={`${draftParams.rvrFt.toLocaleString()} ft`}
              limitText="Min: 2,400 ft"
              breached={draftParams.rvrFt < 2400}
              min={300}
              max={6000}
              step={100}
              value={draftParams.rvrFt}
              onChange={(v) => updateParam('rvrFt', v)}
            />
            <ParameterSlider
              label="Ice Accretion"
              valueDisplay={`${draftParams.icingMm.toFixed(1)} mm`}
              limitText="Limit: 4.0 mm"
              breached={draftParams.icingMm > 4}
              min={0}
              max={16}
              step={0.2}
              value={draftParams.icingMm}
              onChange={(v) => updateParam('icingMm', v)}
            />
            <ParameterSlider
              label="Ambient Temp"
              valueDisplay={`${draftParams.temperatureC} °C`}
              limitText="Envelope: -10..40 °C"
              breached={draftParams.temperatureC < -10 || draftParams.temperatureC > 40}
              min={-20}
              max={45}
              step={1}
              value={draftParams.temperatureC}
              onChange={(v) => updateParam('temperatureC', v)}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
            <ParameterSlider
              label="Catenary Line Voltage"
              valueDisplay={`${draftParams.catenaryVoltageKv.toFixed(1)} kV`}
              limitText="Min: 21.0 kV"
              breached={draftParams.catenaryVoltageKv < 21}
              min={0}
              max={26}
              step={0.2}
              value={draftParams.catenaryVoltageKv}
              onChange={(v) => updateParam('catenaryVoltageKv', v)}
            />
            <ParameterSlider
              label="Hydraulic Sys Pressure"
              valueDisplay={`${draftParams.hydraulicPsi.toLocaleString()} psi`}
              limitText="Min: 2,800 psi"
              breached={draftParams.hydraulicPsi < 2800}
              min={1800}
              max={3200}
              step={20}
              value={draftParams.hydraulicPsi}
              onChange={(v) => updateParam('hydraulicPsi', v)}
            />
            <ParameterSlider
              label="Axle Bearing Temp"
              valueDisplay={`${draftParams.bearingTempC} °C`}
              limitText="Max: 85 °C"
              breached={draftParams.bearingTempC > 85}
              min={35}
              max={135}
              step={1}
              value={draftParams.bearingTempC}
              onChange={(v) => updateParam('bearingTempC', v)}
            />
            <ParameterSlider
              label="Ambient Track Temp"
              valueDisplay={`${draftParams.temperatureC} °C`}
              limitText="Envelope: -10..40 °C"
              breached={draftParams.temperatureC < -10 || draftParams.temperatureC > 40}
              min={-20}
              max={45}
              step={1}
              value={draftParams.temperatureC}
              onChange={(v) => updateParam('temperatureC', v)}
            />
          </div>
        )}

        {/* Simulator Action Footer */}
        <div className="pt-4 border-t border-slate-50/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs">
            <Gauge className={`w-4 h-4 shrink-0 ${anyBreached ? 'text-rose-400' : 'text-emerald-400'}`} />
            <span className={anyBreached ? 'text-rose-300 font-medium' : 'text-emerald-300 font-medium'}>
              {anyBreached
                ? 'Threshold Breach Detected — Ready to Dispatch Recovery Pipeline'
                : 'Parameters Within Nominal Envelope — Adjust sliders beyond limits to trigger autonomous agents'}
            </span>
          </div>

          <button
            type="button"
            disabled={isSimulating || !streamConnected}
            onClick={() => onSimulateFromParams(simMode, draftParams)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md gloss-primary text-white disabled:opacity-45 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
          >
            <span>
              {!streamConnected
                ? 'Operations Link Standby'
                : isSimulating
                ? 'Running Recovery Agents...'
                : 'Dispatch Autonomous Pipeline'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {simulationNotice && (
          <div className="text-xs text-sky-300 border-t border-slate-50/10 pt-3">
            {simulationNotice}
          </div>
        )}
      </HoloCard3D>

      {/* Filter & Search Toolbar */}
      <HoloCard3D intensity="subtle" className="px-4 py-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-white/35 border border-slate-50/10 rounded-md self-start">
            {(
              [
                { id: 'all', label: 'All Feeds' },
                { id: 'weather', label: 'Weather' },
                { id: 'asset_health', label: 'Asset Health' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  sourceFilter === tab.id
                    ? 'bg-slate-50/15 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'text-slate-400 hover:text-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by ID, hub, or fault..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/35 border border-slate-50/10 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>
        </div>
      </HoloCard3D>

      {/* Main 2-Column Split: Event Stream Table + Telemetry Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <HoloCard3D intensity="subtle" className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-50/10 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-50">
                Disruption Feed ({filteredEvents.length})
              </h2>
              <span className="text-xs text-slate-400">
                Click row to inspect
              </span>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm font-medium text-slate-200">
                  No disruption events loaded yet.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Ensure the operations backend service is running or adjust filters.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-50/10 bg-white/25 text-xs font-medium text-slate-400">
                      <th className="py-2.5 px-4 whitespace-nowrap">Event ID</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Source</th>
                      <th className="py-2.5 px-3">Disruption & Corridor</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Severity</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Detected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50/[0.06] text-sm">
                    {filteredEvents.map((evt) => {
                      const isSelected = selectedEvent?.id === evt.id;
                      const severityColor =
                        evt.severity === 'Critical'
                          ? 'text-rose-400'
                          : evt.severity === 'High'
                          ? 'text-amber-400'
                          : 'text-sky-300';

                      return (
                        <tr
                          key={evt.id}
                          onClick={() => onSelectEvent(evt.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-sky-500/15' : 'hover:bg-slate-50/[0.04]'
                          }`}
                        >
                          <td className="py-3 px-4 font-mono text-xs font-semibold text-sky-300 whitespace-nowrap tabular-nums">
                            {evt.id}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                              {evt.source === 'weather' ? (
                                <CloudLightning className="w-3.5 h-3.5 text-sky-400" />
                              ) : (
                                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                              )}
                              <span>{evt.source === 'weather' ? 'Weather' : 'Asset Health'}</span>
                            </span>
                          </td>
                          <td className="py-3 px-3 min-w-[220px]">
                            <div className="font-medium text-slate-100 text-xs leading-snug">
                              {evt.title}
                            </div>
                            <div className="text-xs text-slate-400 mt-0.5">
                              {evt.location} · {evt.lifecycle}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 text-xs font-semibold ${severityColor}`}>
                              <AlertTriangle className="w-3.5 h-3.5" />
                              <span>{evt.severity}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-slate-400 whitespace-nowrap tabular-nums">
                            {evt.detectedAt}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </HoloCard3D>
        </div>

        {/* Right: Telemetry Inspector */}
        <div className="lg:col-span-5">
          <HoloCard3D intensity="subtle" className="p-5 space-y-5">
            {selectedEvent ? (
              <>
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-sky-300">
                      {selectedEvent.id}
                    </span>
                    <span className="truncate">{selectedEvent.sourceName}</span>
                  </div>
                  <h2 className="mt-1.5 text-lg font-semibold text-slate-50 leading-snug">
                    {selectedEvent.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {selectedEvent.location} · Detected at {selectedEvent.detectedAt}
                  </p>
                  <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                    {selectedEvent.summary}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-50/10">
                  <h3 className="text-xs font-semibold text-slate-200 mb-3">
                    Recorded Parameter Thresholds
                  </h3>
                  <div className="space-y-2">
                    {selectedEvent.metrics.map((metric) => (
                      <div
                        key={metric.label}
                        className="tile-3d rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs"
                      >
                        <div>
                          <div className="font-medium text-slate-200">{metric.label}</div>
                          <div className="text-slate-400">Limit: {metric.threshold}</div>
                        </div>
                        <div className="text-right">
                          <div
                            className={`font-mono font-semibold tabular-nums ${
                              metric.breached ? 'text-rose-400' : 'text-slate-100'
                            }`}
                          >
                            {metric.value}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {metric.breached ? 'Threshold Breached' : 'Within Limit'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-50/10">
                  <h3 className="text-xs font-semibold text-slate-200 mb-2.5">
                    Computed Operational Footprint
                  </h3>
                  <div className="grid grid-cols-3 gap-3 text-xs">
                    <div className="tile-3d rounded-lg p-3">
                      <div className="text-slate-400">Services</div>
                      <div className="mt-0.5 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                        {totalServices}
                      </div>
                    </div>
                    <div className="tile-3d rounded-lg p-3">
                      <div className="text-slate-400">Travelers</div>
                      <div className="mt-0.5 text-lg font-mono font-semibold text-slate-50 tabular-nums">
                        {totalPax.toLocaleString()}
                      </div>
                    </div>
                    <div className="tile-3d rounded-lg p-3">
                      <div className="text-slate-400">Crew At Risk</div>
                      <div className="mt-0.5 text-lg font-mono font-semibold text-amber-400 tabular-nums">
                        {crewAtRisk}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-50/10">
                  <button
                    type="button"
                    onClick={onProceedToImpact}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium gloss-primary text-white rounded-md transition-all"
                  >
                    <span>Proceed to Impacted Operations</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="text-sm text-slate-400 py-8 text-center">
                Select a disruption event or trigger a threshold breach above.
              </div>
            )}
          </HoloCard3D>
        </div>
      </div>
    </div>
  );
};

interface ParameterSliderProps {
  label: string;
  valueDisplay: string;
  limitText: string;
  breached: boolean;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (val: number) => void;
}

const ParameterSlider: React.FC<ParameterSliderProps> = ({
  label,
  valueDisplay,
  limitText,
  breached,
  min,
  max,
  step,
  value,
  onChange,
}) => (
  <div className="tile-3d space-y-2 rounded-lg p-3.5">
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="font-medium text-slate-300 truncate">{label}</span>
      <span
        className={`font-mono font-semibold tabular-nums ${
          breached ? 'text-rose-400' : 'text-sky-300'
        }`}
      >
        {valueDisplay}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full ops-slider"
    />
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-slate-400">{limitText}</span>
      <span className={breached ? 'text-rose-400 font-medium' : 'text-emerald-400'}>
        {breached ? 'Breached' : 'Nominal'}
      </span>
    </div>
  </div>
);
