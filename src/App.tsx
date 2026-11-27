import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { ApprovalAndNotifyView } from './components/ApprovalAndNotifyView';
import { FeedDetectionView } from './components/FeedDetectionView';
import { ImpactAnalysisView } from './components/ImpactAnalysisView';
import { RecoveryOptionsView } from './components/RecoveryOptionsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import type {
  ApprovalRecord,
  FeedEvent,
  FeedSourceType,
  NewRealPassengerPayload,
  StationState,
  WeatherTelemetryParams,
  WorkflowStage,
} from './types/operations';
import { buildPreviewNotifications, createPreviewEvent } from './utils/previewFallback';

const DEFAULT_PARAMS: WeatherTelemetryParams = {
  hubCode: 'DEN',
  crosswindKt: 56,
  windShearKt: 28,
  rvrFt: 1400,
  icingMm: 3.2,
  temperatureC: -2,
  catenaryVoltageKv: 24.8,
  hydraulicPsi: 3020,
  bearingTempC: 62,
};

export default function App() {
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [stationParams, setStationParams] = useState<WeatherTelemetryParams>(DEFAULT_PARAMS);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [activeStage, setActiveStage] = useState<WorkflowStage>('feed');
  const [isFeedLive, setIsFeedLive] = useState<boolean>(true);
  const [feedTickCount, setFeedTickCount] = useState<number>(1);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [backendConnected, setBackendConnected] = useState<boolean>(false);
  const [llmProviderLabel, setLlmProviderLabel] = useState<string>('azure-foundry:gpt-4.1');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simulationNotice, setSimulationNotice] = useState<string | null>(null);
  const previewSeqRef = useRef<number>(1);

  const loadPreviewFallback = useCallback(() => {
    const denEvt = createPreviewEvent('EVT-9042', 'weather', DEFAULT_PARAMS);
    const ewrEvt = createPreviewEvent('EVT-9039', 'asset_health', {
      hubCode: 'EWR',
      crosswindKt: 18,
      windShearKt: 6,
      rvrFt: 4800,
      icingMm: 1.5,
      temperatureC: 3,
      catenaryVoltageKv: 4.2,
      hydraulicPsi: 3050,
      bearingTempC: 71,
    });
    setBackendConnected(false);
    setLlmProviderLabel('preview (run python main.py)');
    setEvents([denEvt, ewrEvt]);
    setSelectedEventId(denEvt.id);
    setStationParams(DEFAULT_PARAMS);
  }, []);

  const fetchInitialState = useCallback(async () => {
    try {
      const [eventsRes, stationRes] = await Promise.all([
        fetch('/api/events'),
        fetch('/api/telemetry/station'),
      ]);

      if (!eventsRes.ok || !stationRes.ok) {
        throw new Error('Python backend unavailable');
      }

      const eventsData = (await eventsRes.json()) as {
        events: FeedEvent[];
        llmProvider?: string;
      };
      const stationData = (await stationRes.json()) as { station: StationState };

      setBackendConnected(true);
      if (eventsData.llmProvider) {
        setLlmProviderLabel(eventsData.llmProvider);
      }
      setEvents(eventsData.events);
      if (eventsData.events.length > 0) {
        setSelectedEventId((curr) =>
          curr && eventsData.events.some((e) => e.id === curr)
            ? curr
            : eventsData.events[0].id
        );
      }
      if (stationData.station) {
        setStationParams(stationData.station);
      }
    } catch {
      loadPreviewFallback();
    } finally {
      setIsLoading(false);
    }
  }, [loadPreviewFallback]);

  useEffect(() => {
    fetchInitialState();
  }, [fetchInitialState]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? events[0] ?? null,
    [events, selectedEventId]
  );

  // Live atmospheric / sensor drift polling
  useEffect(() => {
    if (!isFeedLive || isLoading) return;
    const timer = window.setInterval(async () => {
      const nextTick = feedTickCount + 1;
      setFeedTickCount(nextTick);

      if (!backendConnected) return;
      try {
        const shouldTrigger = nextTick === 4 && events.length < 5;
        const res = await fetch('/api/telemetry/pulse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ triggerDisruption: shouldTrigger }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          station: StationState;
          event: FeedEvent | null;
        };
        if (data.station) setStationParams(data.station);
        if (data.event) setEvents((curr) => [data.event!, ...curr]);
      } catch {
        // Ignore transient poll errors
      }
    }, 9000);
    return () => window.clearInterval(timer);
  }, [isFeedLive, isLoading, feedTickCount, events.length, backendConnected]);

  const handleSimulateFromParams = async (
    source: FeedSourceType,
    params: WeatherTelemetryParams
  ) => {
    setIsSimulating(true);
    setSimulationNotice(null);

    if (!backendConnected) {
      const hasWeatherBreach =
        params.crosswindKt > 35 ||
        params.windShearKt > 15 ||
        params.rvrFt < 2400 ||
        params.icingMm > 4;
      const hasAssetBreach =
        params.catenaryVoltageKv < 21 ||
        params.hydraulicPsi < 2800 ||
        params.bearingTempC > 85;
      setStationParams(params);
      if (!hasWeatherBreach && !hasAssetBreach) {
        setSimulationNotice('Parameters within nominal limits. Breach a threshold to trigger a disruption.');
        setIsSimulating(false);
        return;
      }
      const newEvt = createPreviewEvent(
        `EVT-${9050 + previewSeqRef.current++}`,
        source,
        params
      );
      setEvents((prev) => [newEvt, ...prev]);
      setSelectedEventId(newEvt.id);
      setSimulationNotice(`Preview disruption ${newEvt.id} generated. Start python main.py for Azure OpenAI + SQLite.`);
      setIsSimulating(false);
      return;
    }

    try {
      const res = await fetch('/api/telemetry/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source, params }),
      });
      if (!res.ok) {
        throw new Error('Simulation request failed');
      }
      const data = (await res.json()) as {
        station: StationState;
        breached: boolean;
        event: FeedEvent | null;
        message?: string;
      };

      setStationParams(data.station);
      if (data.breached && data.event) {
        setEvents((prev) => [data.event!, ...prev]);
        setSelectedEventId(data.event.id);
        setSimulationNotice(
          `Disruption ${data.event.id} synthesized (${data.event.llmProvider ?? 'Azure OpenAI'}) and persisted to SQLite.`
        );
      } else {
        setSimulationNotice(
          data.message ??
            'Parameters saved within nominal thresholds. No disruption triggered.'
        );
      }
    } catch (err) {
      setSimulationNotice(
        err instanceof Error ? err.message : 'Failed to simulate parameters'
      );
    } finally {
      setIsSimulating(false);
    }
  };

  const handleSelectEvent = (id: string) => {
    setSelectedEventId(id);
    setMobileMenuOpen(false);
  };

  const handleAddRealPassenger = async (payload: NewRealPassengerPayload) => {
    if (!selectedEvent) return;
    if (!backendConnected) {
      const newPax = {
        id: `${selectedEvent.id}-REAL-${Date.now()}`,
        pnr: payload.pnr,
        name: payload.name,
        serviceCode: payload.serviceCode,
        mode: payload.mode,
        tier: payload.tier,
        connectionRisk: payload.connectionRisk,
        specialAssistance: null,
        preferredChannel: payload.preferredChannel,
        contact: payload.contact,
        isRealUser: true,
        recommendedAction: 'Priority protected rebooking & real traveler alert',
      };
      setEvents((prev) =>
        prev.map((evt) =>
          evt.id === selectedEvent.id
            ? { ...evt, impactedPassengers: [newPax, ...evt.impactedPassengers] }
            : evt
        )
      );
      return;
    }

    const res = await fetch(
      `/api/events/${encodeURIComponent(selectedEvent.id)}/passengers`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) return;
    const data = (await res.json()) as {
      passenger: FeedEvent['impactedPassengers'][number];
    };
    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === selectedEvent.id
          ? {
              ...evt,
              impactedPassengers: [data.passenger, ...evt.impactedPassengers],
            }
          : evt
      )
    );
  };

  const handleSelectOption = async (optionId: string) => {
    if (!selectedEvent) return;
    const nextLifecycle =
      selectedEvent.lifecycle === 'Detected' || selectedEvent.lifecycle === 'Under Review'
        ? 'Plan Selected'
        : selectedEvent.lifecycle;

    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === selectedEvent.id
          ? { ...evt, selectedOptionId: optionId, lifecycle: nextLifecycle }
          : evt
      )
    );

    if (backendConnected) {
      await fetch(`/api/events/${encodeURIComponent(selectedEvent.id)}/lifecycle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lifecycle: nextLifecycle,
          selectedOptionId: optionId,
        }),
      });
    }
  };

  const handleAdvanceStage = async () => {
    if (!selectedEvent) return;
    if (activeStage === 'feed') {
      if (selectedEvent.lifecycle === 'Detected') {
        setEvents((prev) =>
          prev.map((evt) =>
            evt.id === selectedEvent.id
              ? { ...evt, lifecycle: 'Under Review' }
              : evt
          )
        );
        if (backendConnected) {
          await fetch(`/api/events/${encodeURIComponent(selectedEvent.id)}/lifecycle`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lifecycle: 'Under Review' }),
          });
        }
      }
      setActiveStage('impact');
    } else if (activeStage === 'impact') {
      setActiveStage('recovery');
    } else if (activeStage === 'recovery' && selectedEvent.selectedOptionId) {
      setActiveStage('approval');
    }
  };

  const handleApprovePlan = async (record: ApprovalRecord) => {
    if (!selectedEvent) return;
    const option = selectedEvent.recoveryOptions.find(
      (o) => o.id === selectedEvent.selectedOptionId
    );
    if (!option) return;

    if (!backendConnected) {
      const previewNotifs = buildPreviewNotifications(selectedEvent, option);
      setEvents((prev) =>
        prev.map((evt) =>
          evt.id === selectedEvent.id
            ? {
                ...evt,
                lifecycle: 'Approved & Notified',
                approvalRecord: record,
                notifications: previewNotifs,
              }
            : evt
        )
      );
      return;
    }

    const res = await fetch(
      `/api/events/${encodeURIComponent(selectedEvent.id)}/approve`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      }
    );

    if (!res.ok) return;
    const data = (await res.json()) as {
      notifications: FeedEvent['notifications'];
    };

    const targetEventId = selectedEvent.id;
    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === targetEventId
          ? {
              ...evt,
              lifecycle: 'Approved & Notified',
              approvalRecord: record,
              notifications: data.notifications,
            }
          : evt
      )
    );
  };

  const handleResendNotification = async (notificationId: string) => {
    if (!selectedEvent || !backendConnected) return;
    const targetEventId = selectedEvent.id;
    const res = await fetch(
      `/api/notifications/${encodeURIComponent(notificationId)}/resend`,
      { method: 'POST' }
    );
    if (!res.ok) return;
    const data = (await res.json()) as {
      notification: FeedEvent['notifications'][number];
    };

    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === targetEventId
          ? {
              ...evt,
              notifications: evt.notifications.map((n) =>
                n.id === notificationId ? data.notification : n
              ),
            }
          : evt
      )
    );
  };

  if (isLoading || !selectedEvent) {
    return (
      <div className="min-h-screen ops-ambient-canvas flex items-center justify-center p-6">
        <div className="glass-panel rounded-xl p-8 max-w-md w-full space-y-4">
          <div className="h-5 w-48 bg-white/10 rounded animate-pulse" />
          <div className="h-4 w-full bg-white/[0.06] rounded animate-pulse" />
          <div className="h-4 w-3/4 bg-white/[0.06] rounded animate-pulse" />
        </div>
      </div>
    );
  }

  const selectedOption =
    selectedEvent.recoveryOptions.find(
      (o) => o.id === selectedEvent.selectedOptionId
    ) ?? null;

  return (
    <div className="min-h-screen flex ops-ambient-canvas text-slate-100">
      {/* Desktop Sidebar */}
      <div className="hidden lg:block">
        <Sidebar
          activeStage={activeStage}
          onSelectStage={(stage) => setActiveStage(stage)}
          events={events}
          selectedEventId={selectedEvent.id}
          onSelectEvent={handleSelectEvent}
          isFeedLive={isFeedLive}
          onToggleFeedLive={() => setIsFeedLive((v) => !v)}
          hasSelectedOption={Boolean(selectedEvent.selectedOptionId)}
          backendConnected={backendConnected}
          llmProviderLabel={llmProviderLabel}
        />
      </div>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-50 flex">
            <Sidebar
              activeStage={activeStage}
              onSelectStage={(stage) => {
                setActiveStage(stage);
                setMobileMenuOpen(false);
              }}
              events={events}
              selectedEventId={selectedEvent.id}
              onSelectEvent={handleSelectEvent}
              isFeedLive={isFeedLive}
              onToggleFeedLive={() => setIsFeedLive((v) => !v)}
              hasSelectedOption={Boolean(selectedEvent.selectedOptionId)}
              backendConnected={backendConnected}
              llmProviderLabel={llmProviderLabel}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="m-3 p-2 h-10 w-10 rounded-md glass-panel text-white flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center lg:block bg-[#080D1A]/75 border-b border-white/10 lg:border-b-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden ml-4 p-2 rounded-md text-slate-200 hover:bg-white/10"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <TopBar
              activeStage={activeStage}
              selectedEvent={selectedEvent}
              hasSelectedOption={Boolean(selectedEvent.selectedOptionId)}
              isApproved={Boolean(selectedEvent.approvalRecord)}
              onAdvanceStage={handleAdvanceStage}
            />
          </div>
        </div>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeStage === 'feed' && (
            <FeedDetectionView
              events={events}
              selectedEvent={selectedEvent}
              stationParams={stationParams}
              onSelectEvent={handleSelectEvent}
              onSimulateFromParams={handleSimulateFromParams}
              onProceedToImpact={handleAdvanceStage}
              feedTickCount={feedTickCount}
              isFeedLive={isFeedLive}
              isSimulating={isSimulating}
              simulationNotice={simulationNotice}
            />
          )}

          {activeStage === 'impact' && (
            <ImpactAnalysisView
              event={selectedEvent}
              onAddRealPassenger={handleAddRealPassenger}
              onProceedToRecovery={() => setActiveStage('recovery')}
            />
          )}

          {activeStage === 'recovery' && (
            <RecoveryOptionsView
              event={selectedEvent}
              selectedOptionId={selectedEvent.selectedOptionId}
              onSelectOption={handleSelectOption}
              onProceedToApproval={() => setActiveStage('approval')}
            />
          )}

          {activeStage === 'approval' && (
            <ApprovalAndNotifyView
              event={selectedEvent}
              selectedOption={selectedOption}
              approvalRecord={selectedEvent.approvalRecord}
              notifications={selectedEvent.notifications}
              onApprovePlan={handleApprovePlan}
              onResendNotification={handleResendNotification}
              onBackToOptions={() => setActiveStage('recovery')}
            />
          )}
        </main>
      </div>
    </div>
  );
}
