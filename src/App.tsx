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
  VoiceNotice,
  VoiceRebookSession,
  WeatherTelemetryParams,
  WorkOrderRecord,
  WorkflowStage,
} from './types/operations';

/** FastAPI errors carry {detail: string | validation list}; turn either into a readable message. */
async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (typeof body?.detail === 'string') return body.detail;
    if (Array.isArray(body?.detail) && body.detail[0]?.msg) {
      const d = body.detail[0];
      return `${fallback} ${Array.isArray(d.loc) ? d.loc[d.loc.length - 1] + ': ' : ''}${d.msg}`;
    }
  } catch {
    // not JSON
  }
  return `${fallback} (HTTP ${res.status})`;
}

type AgentFeature = 'disruption' | 'dispatch' | 'vision' | 'work_order' | 'voice_call';
type AgentNotice = VoiceNotice;

const AGENT_LABELS: Record<AgentFeature, string> = {
  disruption: 'Disruption pipeline',
  dispatch: 'Approval dispatch',
  vision: 'Vision crowd scan',
  work_order: 'Work-order agent',
  voice_call: 'Recovery call agent',
};
const NO_PENDING: Record<AgentFeature, boolean> = {
  disruption: false,
  dispatch: false,
  vision: false,
  work_order: false,
  voice_call: false,
};
const NO_REQUESTS: Record<AgentFeature, string | null> = {
  disruption: null,
  dispatch: null,
  vision: null,
  work_order: null,
  voice_call: null,
};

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

  // One tracker for every agent action. Each request carries a requestId that the backend echoes
  // on its result or error, so a console only finishes its own request (results are broadcast to
  // every tab, and phone-call callbacks arrive at any time). Replaces a single shared busy flag
  // that any completion anywhere cleared, which re-enabled buttons mid-request.
  const [agentPending, setAgentPending] = useState<Record<AgentFeature, boolean>>(NO_PENDING);
  const agentRequestRef = useRef<Record<AgentFeature, string | null>>({ ...NO_REQUESTS });
  const agentTimerRef = useRef<Partial<Record<AgentFeature, number>>>({});
  const [agentNotice, setAgentNotice] = useState<AgentNotice | null>(null);
  const isSimulating = agentPending.disruption;
  const [simulationNotice, setSimulationNotice] = useState<string | null>(null);

  const [streamConnected, setStreamConnected] = useState<boolean>(false);
  const [connectionNotice, setConnectionNotice] = useState<string | null>(null);
  const [agentEntries, setAgentEntries] = useState<AgentStreamEntry[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  // Voice rebooking tracks its own in-flight request (by requestId) instead of the shared
  // shared busy flag, which other tabs, phone-call completions and other agents also
  // clear: that let the button re-enable mid-request and caused duplicate rebookings.
  const [voiceRebookPending, setVoiceRebookPending] = useState<boolean>(false);
  const [voiceNotice, setVoiceNotice] = useState<VoiceNotice | null>(null);
  const voiceRequestRef = useRef<string | null>(null);
  const voiceTimeoutRef = useRef<number | null>(null);
  const voiceRequestEventRef = useRef<string | null>(null);

  const finishAgentRequest = useCallback(
    (feature: AgentFeature, requestId?: string | null, notice?: AgentNotice | null) => {
      const current = agentRequestRef.current[feature];
      if (!current || (requestId && requestId !== current)) return false;
      agentRequestRef.current[feature] = null;
      const timer = agentTimerRef.current[feature];
      if (timer !== undefined) {
        window.clearTimeout(timer);
        delete agentTimerRef.current[feature];
      }
      setAgentPending((prev) => ({ ...prev, [feature]: false }));
      if (notice) setAgentNotice(notice);
      return true;
    },
    []
  );

  const startAgentRequest = useCallback(
    (feature: AgentFeature, timeoutMs: number): string | null => {
      if (agentRequestRef.current[feature]) return null; // already in flight: ignore double submit
      const requestId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${feature}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      agentRequestRef.current[feature] = requestId;
      setAgentPending((prev) => ({ ...prev, [feature]: true }));
      setAgentNotice(null);
      agentTimerRef.current[feature] = window.setTimeout(() => {
        finishAgentRequest(feature, requestId, {
          kind: 'error',
          text: `${AGENT_LABELS[feature]} did not respond in time. Check the result before retrying.`,
        });
      }, timeoutMs);
      return requestId;
    },
    [finishAgentRequest]
  );

  const finishVoiceRequest = useCallback((notice: VoiceNotice | null) => {
    const eventId = voiceRequestEventRef.current ?? undefined;
    voiceRequestRef.current = null;
    voiceRequestEventRef.current = null;
    if (voiceTimeoutRef.current !== null) {
      window.clearTimeout(voiceTimeoutRef.current);
      voiceTimeoutRef.current = null;
    }
    setVoiceRebookPending(false);
    setVoiceNotice(notice ? { ...notice, eventId: notice.eventId ?? eventId } : null);
  }, []);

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
            finishAgentRequest('disruption', data.requestId);
            if (data.station) setStationParams(data.station);
            setSimulationNotice(data.message ?? 'Parameters within nominal limits.');
          } else if (data.type === 'graph:disruption_ready' && data.event) {
            if (data.station) setStationParams(data.station);
            const newEvt = data.event as FeedEvent;
            setEvents((prev) => [
              newEvt,
              ...prev.filter((existing) => existing.id !== newEvt.id),
            ]);
            // Only jump to the new incident if this console asked for it; another tab's simulation
            // used to switch everyone's selected incident mid-task.
            if (finishAgentRequest('disruption', data.requestId)) {
              setSelectedEventId(newEvt.id);
              setSimulationNotice(
                `Autonomous disruption assessment ${newEvt.id} verified and active.`
              );
            }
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
            finishAgentRequest('dispatch', data.requestId, data.requestId === agentRequestRef.current.dispatch
              ? { kind: 'success', text: `Plan approved and notifications dispatched for ${data.eventId}.`, eventId: data.eventId }
              : null);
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
                        data.selectedOptionId != null ? data.selectedOptionId : evt.selectedOptionId,
                    }
                  : evt
              )
            );
          } else if (data.type === 'voice:rebook_completed' && data.session) {
            if (data.callRequestId) finishAgentRequest('voice_call', data.callRequestId);
            const sess = data.session as VoiceRebookSession;
            if (data.requestId && data.requestId === voiceRequestRef.current) {
              finishVoiceRequest({
                kind: 'success',
                text: `Rebooked ${sess.passengerName} (${sess.pnr}) onto ${sess.rebookedService}.`,
              });
            }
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
            finishAgentRequest('vision', data.requestId);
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
            finishAgentRequest('work_order', data.requestId);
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
            finishAgentRequest('voice_call', data.requestId);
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
            // Status callbacks (ringing, completed, awaiting choice) do not finish a request.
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
            if (data.scope === 'voice_rebook') {
              // Shown on the Voice Rebooking screen; the feed notice is not visible there.
              if (!data.requestId || data.requestId === voiceRequestRef.current) {
                finishVoiceRequest({ kind: 'error', text: data.message ?? 'Voice rebooking failed.' });
              }
            } else if (data.scope && data.scope in AGENT_LABELS) {
              const feature = data.scope as AgentFeature;
              const text = data.message ?? `${AGENT_LABELS[feature]} failed.`;
              // Errors used to be shown only on the Feed screen, invisible from every other screen.
              const mine = finishAgentRequest(feature, data.requestId, { kind: 'error', text, eventId: data.eventId });
              if (!mine && !data.requestId) setAgentNotice({ kind: 'error', text, eventId: data.eventId });
              if (feature === 'disruption') setSimulationNotice(text);
            } else {
              setSimulationNotice(data.message ?? 'Autonomous pipeline execution notice');
              setAgentNotice({ kind: 'error', text: data.message ?? 'Autonomous pipeline execution notice' });
            }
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
        (Object.keys(AGENT_LABELS) as AgentFeature[]).forEach((feature) => {
          finishAgentRequest(feature, null, {
            kind: 'error',
            text: `Connection dropped while ${AGENT_LABELS[feature].toLowerCase()} was running. Check the result after it reconnects.`,
          });
        });
        if (voiceRequestRef.current) {
          finishVoiceRequest({
            kind: 'error',
            text: 'Connection to the operations service dropped before the rebooking finished. Check the log after it reconnects before submitting again.',
          });
        }
      };
    } catch {
      setStreamConnected(false);
    }
  }, [finishVoiceRequest, finishAgentRequest]);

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
    const requestId = startAgentRequest('disruption', 180000);
    if (!requestId) return;
    setSimulationNotice(null);
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_disruption_graph',
        requestId,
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
    if (!res.ok) {
      throw new Error(await readApiError(res, 'Could not save the traveler.'));
    }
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
    if (selectedEvent.approvalRecord) {
      setAgentNotice({
        kind: 'error',
        text: `${selectedEvent.id} is already approved (${selectedEvent.approvalRecord.optionTitle}); travelers were notified, so the plan can no longer change.`,
        eventId: selectedEvent.id,
      });
      return;
    }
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
      const requestId = startAgentRequest('dispatch', 180000);
      if (!requestId) return;
      wsRef.current.send(
        JSON.stringify({
          action: 'run_dispatch_graph',
          requestId,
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
    if (!res.ok) {
      setAgentNotice({ kind: 'error', text: await readApiError(res, 'Approval failed.'), eventId: selectedEvent.id });
      return;
    }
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
    if (!res.ok) {
      setAgentNotice({ kind: 'error', text: await readApiError(res, 'Retry failed.'), eventId: selectedEvent.id });
      return;
    }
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
    // Ref check (not state) so a fast double-click or Enter+click cannot send twice before
    // React re-renders the disabled button.
    if (voiceRequestRef.current) return;
    const requestId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `voice-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    voiceRequestRef.current = requestId;
    voiceRequestEventRef.current = payload.eventId;
    setVoiceRebookPending(true);
    setVoiceNotice(null);
    setAgentEntries([]);
    voiceTimeoutRef.current = window.setTimeout(() => {
      if (voiceRequestRef.current === requestId) {
        finishVoiceRequest({
          kind: 'error',
          text: 'No response from the rebooking agent after 60 seconds. Check the log before submitting again.',
        });
      }
    }, 60000);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_voice_rebook_graph',
        requestId,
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
    const requestId = startAgentRequest('vision', 90000);
    if (!requestId) return;
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_vision_crowd_graph',
        requestId,
        ...payload,
      })
    );
  };

  const handleGenerateWorkOrder = (eventId: string, subsystemFocus: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    const requestId = startAgentRequest('work_order', 120000);
    if (!requestId) return;
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'run_work_order_graph',
        requestId,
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
    const requestId = startAgentRequest('voice_call', 60000);
    if (!requestId) return;
    setAgentEntries([]);
    wsRef.current.send(
      JSON.stringify({
        action: 'initiate_recovery_call',
        requestId,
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
    const requestId = startAgentRequest('voice_call', 90000);
    if (!requestId) return;
    wsRef.current.send(
      JSON.stringify({
        action: 'complete_recovery_call_speech',
        requestId,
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
    if (!res.ok) {
      setAgentNotice({ kind: 'error', text: await readApiError(res, 'Could not update the work order.') });
      return;
    }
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

          {/* Results and errors of agent actions, visible on every screen (they used to appear
              only on the Feed screen). Notices tied to another incident are hidden. */}
          {agentNotice && (!agentNotice.eventId || agentNotice.eventId === selectedEvent?.id) && (
            <div
              role={agentNotice.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-start justify-between gap-3 rounded-md border px-4 py-2.5 text-xs ${
                agentNotice.kind === 'error'
                  ? 'border-rose-400/40 bg-rose-500/10 text-rose-300'
                  : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <span>{agentNotice.text}</span>
              <button
                type="button"
                onClick={() => setAgentNotice(null)}
                className="shrink-0 text-slate-400 hover:text-slate-50"
                aria-label="Dismiss message"
              >
                ✕
              </button>
            </div>
          )}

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
              key={selectedEvent.id}
              event={selectedEvent}
              onAddRealPassenger={handleAddRealPassenger}
              onProceedToRecovery={() => setActiveStage('recovery')}
            />
          )}

          {activeStage === 'recovery' && selectedEvent && (
            <RecoveryOptionsView
              key={selectedEvent.id}
              event={selectedEvent}
              selectedOptionId={selectedEvent.selectedOptionId}
              onSelectOption={handleSelectOption}
              onProceedToApproval={() => setActiveStage('approval')}
            />
          )}

          {activeStage === 'approval' && selectedEvent && (
            <ApprovalAndNotifyView
              key={selectedEvent.id}
              event={selectedEvent}
              selectedOption={selectedOption}
              approvalRecord={selectedEvent.approvalRecord}
              notifications={selectedEvent.notifications}
              onApprovePlan={handleApprovePlan}
              onResendNotification={handleResendNotification}
              onInitiateRecoveryCall={handleInitiateRecoveryCall}
              onCompleteRecoveryCallSpeech={handleCompleteRecoveryCallSpeech}
              isCallProcessing={agentPending.voice_call}
              isDispatching={agentPending.dispatch}
              streamConnected={streamConnected}
              onBackToOptions={() => setActiveStage('recovery')}
            />
          )}

          {activeStage === 'voice' && selectedEvent && (
            <VoiceRebookingView
              // Remount per incident so the selected PNR, transcript and mic state never carry
              // over from another incident's manifest.
              key={selectedEvent.id}
              event={selectedEvent}
              onRunVoiceRebook={handleRunVoiceRebook}
              isProcessing={voiceRebookPending}
              notice={voiceNotice?.eventId === selectedEvent.id ? voiceNotice : null}
              onDismissNotice={() => setVoiceNotice(null)}
              streamConnected={streamConnected}
            />
          )}

          {activeStage === 'vision' && selectedEvent && (
            <VisionCrowdView
              key={selectedEvent.id}
              event={selectedEvent}
              onRunVisionScan={handleRunVisionScan}
              isScanning={agentPending.vision}
              streamConnected={streamConnected}
            />
          )}

          {activeStage === 'work_orders' && selectedEvent && (
            <WorkOrdersView
              key={selectedEvent.id}
              event={selectedEvent}
              onGenerateWorkOrder={handleGenerateWorkOrder}
              onUpdateWorkOrderStatus={handleUpdateWorkOrderStatus}
              isGenerating={agentPending.work_order}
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
