import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AgentPipelineHUD } from './components/AgentPipelineHUD';
import { ApprovalAndNotifyView } from './components/ApprovalAndNotifyView';
import { FeedDetectionView } from './components/FeedDetectionView';
import { HoloCard3D } from './components/HoloCard3D';
import { ImpactAnalysisView } from './components/ImpactAnalysisView';
import { LandingPage } from './components/LandingPage';
import { RecoveryOptionsView } from './components/RecoveryOptionsView';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { VisionCrowdView } from './components/VisionCrowdView';
import { VoiceRebookingView } from './components/VoiceRebookingView';
import { WorkOrdersView } from './components/WorkOrdersView';
import type {
  AgentStreamEntry,
  AppView,
  ApprovalRecord,
  FeedEvent,
  FeedSourceType,
  NewRealPassengerPayload,
  StationState,
  VisionCrowdScan,
  VoiceCallRecord,
  VoiceRebookSession,
  WeatherTelemetryParams,
  WorkOrderRecord,
  WorkflowStage,
} from './types/operations';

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
  const [appView, setAppView] = useState<AppView>('landing');
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [stationParams, setStationParams] = useState<WeatherTelemetryParams>(DEFAULT_PARAMS);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [activeStage, setActiveStage] = useState<WorkflowStage>('feed');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [isBonusAgentRunning, setIsBonusAgentRunning] = useState<boolean>(false);
  const [simulationNotice, setSimulationNotice] = useState<string | null>(null);

  const [streamConnected, setStreamConnected] = useState<boolean>(false);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);
  const [agentEntries, setAgentEntries] = useState<AgentStreamEntry[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  const fetchInitialState = useCallback(async () => {
    try {
      const [eventsRes, stationRes] = await Promise.all([
        fetch('/api/events'),
        fetch('/api/telemetry/station'),
      ]);

      if (!eventsRes.ok || !stationRes.ok) {
        throw new Error('Operations service unavailable');
      }

      const eventsData = (await eventsRes.json()) as {
        events: FeedEvent[];
      };
      const stationData = (await stationRes.json()) as { station: StationState };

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
      // Operations link notice handles offline state
    }
  }, []);

  const connectStream = useCallback(() => {
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const streamUrl = `${protocol}//${window.location.host}/ws/agents`;

    try {
      const ws = new WebSocket(streamUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setStreamConnected(true);
        setConnectionNotice(null);
      };

      ws.onmessage = (msgEvent) => {
        try {
          const data = JSON.parse(msgEvent.data as string);
          const nowStr = new Date().toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false,
          });

          if (data.type === 'ws:connected') {
            setStreamConnected(true);
            setConnectionNotice(null);
          } else if (data.type === 'agent:started') {
            const entryId = `${data.eventId ?? 'EVT'}-${data.agent}`;
            setAgentEntries((prev) => [
              {
                id: entryId,
                agent: data.agent,
                label: data.label ?? data.agent,
                status: 'running',
                message: data.message ?? '',
                tokenBuffer: '',
                timestamp: nowStr,
              },
              ...prev.filter((e) => e.id !== entryId),
            ]);
          } else if (data.type === 'agent:token') {
            const entryId = `${data.eventId ?? 'EVT'}-${data.agent}`;
            setAgentEntries((prev) =>
              prev.map((e) =>
                e.id === entryId
                  ? { ...e, tokenBuffer: `${e.tokenBuffer}${data.token ?? ''}` }
                  : e
              )
            );
          } else if (data.type === 'agent:completed') {
            const entryId = `${data.eventId ?? 'EVT'}-${data.agent}`;
            setAgentEntries((prev) =>
              prev.map((e) =>
                e.id === entryId
                  ? {
                      ...e,
                      status: 'completed',
                      message: data.message ?? e.message,
                      timestamp: nowStr,
                    }
                  : e
              )
            );
          } else if (data.type === 'graph:nominal') {
            setIsSimulating(false);
            if (data.station) setStationParams(data.station);
            setSimulationNotice(data.message ?? 'Parameters within nominal limits.');
          } else if (data.type === 'graph:disruption_ready' && data.event) {
            setIsSimulating(false);
            if (data.station) setStationParams(data.station);
            const newEvt = data.event as FeedEvent;
            setEvents((prev) => [
              newEvt,
              ...prev.filter((existing) => existing.id !== newEvt.id),
            ]);
            setSelectedEventId(newEvt.id);
            setSimulationNotice(
              `Autonomous disruption assessment ${newEvt.id} verified and active.`
            );
          } else if (data.type === 'notification:dispatched' && data.notification) {
            const notif = data.notification as FeedEvent['notifications'][number];
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                const exists = evt.notifications.some((n) => n.id === notif.id);
                return {
                  ...evt,
                  notifications: exists
                    ? evt.notifications.map((n) => (n.id === notif.id ? notif : n))
                    : [...evt.notifications, notif],
                };
              })
            );
          } else if (data.type === 'dispatch:completed') {
            setEvents((prev) =>
              prev.map((evt) =>
                evt.id === data.eventId
                  ? {
                      ...evt,
                      lifecycle: 'Approved & Notified',
                      approvalRecord: data.approvalRecord,
                      notifications: data.notifications,
                    }
                  : evt
              )
            );
          } else if (data.type === 'passenger:added' && data.passenger) {
            const pax = data.passenger as FeedEvent['impactedPassengers'][number];
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                if (evt.impactedPassengers.some((p) => p.id === pax.id)) return evt;
                return {
                  ...evt,
                  impactedPassengers: [pax, ...evt.impactedPassengers],
                };
              })
            );
          } else if (data.type === 'event:updated') {
            setEvents((prev) =>
              prev.map((evt) =>
                evt.id === data.eventId
                  ? {
                      ...evt,
                      lifecycle: data.lifecycle,
                      selectedOptionId:
                        data.selectedOptionId !== undefined
                          ? data.selectedOptionId
                          : evt.selectedOptionId,
                    }
                  : evt
              )
            );
          } else if (data.type === 'voice:rebook_completed' && data.session) {
            setIsBonusAgentRunning(false);
            const sess = data.session as VoiceRebookSession;
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                const existing = evt.voiceSessions ?? [];
                if (existing.some((x) => x.id === sess.id)) return evt;
                return {
                  ...evt,
                  voiceSessions: [sess, ...existing],
                  impactedPassengers: evt.impactedPassengers.map((p) =>
                    p.pnr === sess.pnr ? { ...p, recommendedAction: sess.actionTaken } : p
                  ),
                };
              })
            );
          } else if (data.type === 'vision:scan_completed' && data.scan) {
            setIsBonusAgentRunning(false);
            const scan = data.scan as VisionCrowdScan;
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                const existing = evt.visionScans ?? [];
                if (existing.some((x) => x.id === scan.id)) return evt;
                return {
                  ...evt,
                  visionScans: [scan, ...existing],
                };
              })
            );
          } else if (data.type === 'work_order:created' && data.workOrder) {
            setIsBonusAgentRunning(false);
            const wo = data.workOrder as WorkOrderRecord;
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                const existing = evt.workOrders ?? [];
                if (existing.some((x) => x.id === wo.id)) return evt;
                return {
                  ...evt,
                  workOrders: [wo, ...existing],
                };
              })
            );
          } else if (data.type === 'work_order:updated' && data.workOrder) {
            const wo = data.workOrder as WorkOrderRecord;
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                return {
                  ...evt,
                  workOrders: (evt.workOrders ?? []).map((x) => (x.id === wo.id ? wo : x)),
                };
              })
            );
          } else if (data.type === 'voice_call:started' && data.call) {
            setIsBonusAgentRunning(false);
            const call = data.call as VoiceCallRecord;
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                const existing = evt.voiceCalls ?? [];
                return {
                  ...evt,
                  voiceCalls: [call, ...existing.filter((c) => c.id !== call.id)],
                };
              })
            );
          } else if (data.type === 'voice_call:updated' && data.call) {
            setIsBonusAgentRunning(false);
            const call = data.call as VoiceCallRecord;
            setEvents((prev) =>
              prev.map((evt) => {
                if (evt.id !== data.eventId) return evt;
                const existing = evt.voiceCalls ?? [];
                const found = existing.some((c) => c.id === call.id);
                return {
                  ...evt,
                  voiceCalls: found
                    ? existing.map((c) => (c.id === call.id ? call : c))
                    : [call, ...existing],
                  impactedPassengers: call.rebookedService
                    ? evt.impactedPassengers.map((p) =>
                        p.pnr === call.pnr
                          ? {
                              ...p,
                              recommendedAction: `Voice Call Rebooked (${call.selectedAlternative || 'Confirmed'}) -> ${call.rebookedService}`,
                            }
                          : p
                      )
                    : evt.impactedPassengers,
                };
              })
            );
          } else if (data.type === 'graph:error') {
            setIsSimulating(false);
            setIsBonusAgentRunning(false);
            setSimulationNotice(data.message ?? 'Autonomous pipeline execution notice');
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        setStreamConnected(false);
        setConnectionNotice(
          'Operations service is currently offline. Start the local backend service to stream live autonomous agents.'
        );
      };

      ws.onclose = () => {
        setStreamConnected(false);
      };
    } catch {
      setStreamConnected(false);
    }
  }, []);

  useEffect(() => {
    if (appView !== 'console') return;
    fetchInitialState();
    connectStream();

    const retryTimer = window.setInterval(() => {
      if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) {
        connectStream();
      }
    }, 4500);

    return () => {
      window.clearInterval(retryTimer);
    };
  }, [appView, fetchInitialState, connectStream]);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) ?? events[0] ?? null,
    [events, selectedEventId]
  );

  const handleSimulateFromParams = (
    source: FeedSourceType,
    params: WeatherTelemetryParams
  ) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setConnectionNotice(
        'Operations link is offline. Start the operations service and click Connect.'
      );
      return;
    }
    setIsSimulating(true);
    setSimulationNotice(null);
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_disruption_graph',
        source,
        params,
      })
    );
  };

  const handleSelectEvent = (id: string) => {
    setSelectedEventId(id);
    setMobileMenuOpen(false);
  };

  const handleAddRealPassenger = async (payload: NewRealPassengerPayload) => {
    if (!selectedEvent) return;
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
      prev.map((evt) => {
        if (evt.id !== selectedEvent.id) return evt;
        if (evt.impactedPassengers.some((p) => p.id === data.passenger.id)) return evt;
        return {
          ...evt,
          impactedPassengers: [data.passenger, ...evt.impactedPassengers],
        };
      })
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

    await fetch(`/api/events/${encodeURIComponent(selectedEvent.id)}/lifecycle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lifecycle: nextLifecycle,
        selectedOptionId: optionId,
      }),
    });
  };

  const handleAdvanceStage = async () => {
    if (!selectedEvent) return;
    if (activeStage === 'feed') {
      if (selectedEvent.lifecycle === 'Detected') {
        await fetch(`/api/events/${encodeURIComponent(selectedEvent.id)}/lifecycle`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lifecycle: 'Under Review' }),
        });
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
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          action: 'run_dispatch_graph',
          approval: record,
        })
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
    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === selectedEvent.id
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
    if (!selectedEvent) return;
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
        evt.id === selectedEvent.id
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

  const handleRunVoiceRebook = (payload: {
    eventId: string;
    channel: 'Kiosk' | 'Phone';
    language: string;
    transcript: string;
    pnr: string;
  }) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setIsBonusAgentRunning(true);
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_voice_rebook_graph',
        ...payload,
      })
    );
  };

  const handleRunVisionScan = (payload: {
    eventId: string;
    zoneName: string;
    imageDataUrl: string;
  }) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setIsBonusAgentRunning(true);
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_vision_crowd_graph',
        ...payload,
      })
    );
  };

  const handleGenerateWorkOrder = (eventId: string, subsystemFocus: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setIsBonusAgentRunning(true);
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_work_order_graph',
        eventId,
        subsystemFocus,
      })
    );
  };

  const handleInitiateRecoveryCall = (payload: {
    eventId: string;
    phoneNumber: string;
    countryCode: string;
    language: string;
    pnr: string;
    passengerName: string;
  }) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setIsBonusAgentRunning(true);
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'initiate_recovery_call',
        ...payload,
      })
    );
  };

  const handleCompleteRecoveryCallSpeech = (payload: {
    callId: string;
    passengerSpeech: string;
    digits?: string;
  }) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setIsBonusAgentRunning(true);
    wsRef.current.send(
      JSON.stringify({
        action: 'complete_recovery_call_speech',
        ...payload,
      })
    );
  };

  const handleUpdateWorkOrderStatus = async (
    workOrderId: string,
    status: WorkOrderRecord['status']
  ) => {
    const res = await fetch(`/api/work-orders/${encodeURIComponent(workOrderId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { workOrder: WorkOrderRecord };
    setEvents((prev) =>
      prev.map((evt) =>
        evt.id === data.workOrder.eventId
          ? {
              ...evt,
              workOrders: (evt.workOrders ?? []).map((w) =>
                w.id === data.workOrder.id ? data.workOrder : w
              ),
            }
          : evt
      )
    );
  };

  if (appView === 'landing') {
    return <LandingPage onEnterConsole={() => setAppView('console')} />;
  }

  const selectedOption =
    selectedEvent?.recoveryOptions.find(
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
          selectedEventId={selectedEvent?.id ?? ''}
          onSelectEvent={handleSelectEvent}
          hasSelectedOption={Boolean(selectedEvent?.selectedOptionId)}
          streamConnected={streamConnected}
          onBackToLanding={() => setAppView('landing')}
        />
      </div>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-white/70 backdrop-blur-sm"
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
              selectedEventId={selectedEvent?.id ?? ''}
              onSelectEvent={handleSelectEvent}
              hasSelectedOption={Boolean(selectedEvent?.selectedOptionId)}
              streamConnected={streamConnected}
              onBackToLanding={() => setAppView('landing')}
            />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="m-3 p-2 h-10 w-10 rounded-md glass-panel text-slate-50 flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center lg:block bg-[#F7FAFF]/85 border-b border-[#B9C9E2]/50 lg:border-b-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="lg:hidden ml-4 p-2 rounded-md text-slate-300 hover:bg-slate-50/10"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex-1 min-w-0">
            <TopBar
              activeStage={activeStage}
              selectedEvent={selectedEvent}
              isApproved={Boolean(selectedEvent?.approvalRecord)}
            />
          </div>
        </div>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Single Unified Live Autonomous Agent Execution HUD */}
          <AgentPipelineHUD
            streamConnected={streamConnected}
            connectionNotice={connectionNotice}
            entries={agentEntries}
            onReconnect={() => {
              fetchInitialState();
              connectStream();
            }}
          />

          {activeStage === 'feed' && (
            <FeedDetectionView
              events={events}
              selectedEvent={selectedEvent}
              stationParams={stationParams}
              onSelectEvent={handleSelectEvent}
              onSimulateFromParams={handleSimulateFromParams}
              onProceedToImpact={handleAdvanceStage}
              isSimulating={isSimulating}
              simulationNotice={simulationNotice}
              streamConnected={streamConnected}
            />
          )}

          {activeStage === 'impact' && selectedEvent && (
            <ImpactAnalysisView
              event={selectedEvent}
              onAddRealPassenger={handleAddRealPassenger}
              onProceedToRecovery={() => setActiveStage('recovery')}
            />
          )}

          {activeStage === 'recovery' && selectedEvent && (
            <RecoveryOptionsView
              event={selectedEvent}
              selectedOptionId={selectedEvent.selectedOptionId}
              onSelectOption={handleSelectOption}
              onProceedToApproval={() => setActiveStage('approval')}
            />
          )}

          {activeStage === 'approval' && selectedEvent && (
            <ApprovalAndNotifyView
              event={selectedEvent}
              selectedOption={selectedOption}
              approvalRecord={selectedEvent.approvalRecord}
              notifications={selectedEvent.notifications}
              onApprovePlan={handleApprovePlan}
              onResendNotification={handleResendNotification}
              onInitiateRecoveryCall={handleInitiateRecoveryCall}
              onCompleteRecoveryCallSpeech={handleCompleteRecoveryCallSpeech}
              isCallProcessing={isBonusAgentRunning}
              streamConnected={streamConnected}
              onBackToOptions={() => setActiveStage('recovery')}
            />
          )}

          {activeStage === 'voice' && selectedEvent && (
            <VoiceRebookingView
              event={selectedEvent}
              onRunVoiceRebook={handleRunVoiceRebook}
              isProcessing={isBonusAgentRunning}
              streamConnected={streamConnected}
            />
          )}

          {activeStage === 'vision' && selectedEvent && (
            <VisionCrowdView
              event={selectedEvent}
              onRunVisionScan={handleRunVisionScan}
              isScanning={isBonusAgentRunning}
              streamConnected={streamConnected}
            />
          )}

          {activeStage === 'work_orders' && selectedEvent && (
            <WorkOrdersView
              event={selectedEvent}
              onGenerateWorkOrder={handleGenerateWorkOrder}
              onUpdateWorkOrderStatus={handleUpdateWorkOrderStatus}
              isGenerating={isBonusAgentRunning}
              streamConnected={streamConnected}
            />
          )}

          {activeStage !== 'feed' && !selectedEvent && (
            <HoloCard3D intensity="normal" className="p-10 text-center max-w-lg mx-auto mt-10 space-y-3">
              <div className="text-base font-semibold text-slate-50">
                No Disruption Event Loaded
              </div>
              <p className="text-xs text-slate-400">
                Ensure the operations backend service is running and trigger a parameter breach on stage 01.
              </p>
              <button
                type="button"
                onClick={() => setActiveStage('feed')}
                className="px-4 py-2 text-xs font-medium gloss-primary text-white rounded-md"
              >
                Return to Simulator
              </button>
            </HoloCard3D>
          )}
        </main>
      </div>
    </div>
  );
}
