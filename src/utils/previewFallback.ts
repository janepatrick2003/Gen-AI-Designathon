import type {
  FeedEvent,
  FeedSourceType,
  NotificationRecord,
  RecoveryOption,
  WeatherTelemetryParams,
} from '../types/operations';

export const PREVIEW_HUBS: Record<
  WeatherTelemetryParams['hubCode'],
  { name: string; corridor: string; flightCode: string; railCode: string }
> = {
  DEN: {
    name: 'Denver Hub & Front Range Rail',
    corridor: 'DEN Airfield / A-Line Rail Corridor',
    flightCode: 'MD 418',
    railCode: 'EX 72',
  },
  EWR: {
    name: 'Newark Liberty & Northeast Corridor',
    corridor: 'Northeast Corridor · Newark–Trenton Track 2',
    flightCode: 'MD 882',
    railCode: 'AC 2154',
  },
  ORD: {
    name: 'Chicago O’Hare & Midwest Rail Link',
    corridor: 'ORD Concourse C / Union Corridor',
    flightCode: 'MD 602',
    railCode: 'RL 305',
  },
  SEA: {
    name: 'Seattle-Tacoma & Sounder Corridor',
    corridor: 'SEA Airfield / Sounder South Rail Line',
    flightCode: 'MD 512',
    railCode: 'SN 1508',
  },
  BOS: {
    name: 'Boston Logan & Route 128 Rail',
    corridor: 'BOS Terminal B / Route 128 Corridor',
    flightCode: 'MD 914',
    railCode: 'NE 176',
  },
};

export function createPreviewEvent(
  eventId: string,
  source: FeedSourceType,
  params: WeatherTelemetryParams
): FeedEvent {
  const hub = PREVIEW_HUBS[params.hubCode];
  const intensity =
    source === 'weather'
      ? Math.min(
          1.5,
          Math.max(
            0.3,
            Math.max(0, (params.crosswindKt - 35) / 25) +
              (params.rvrFt < 2400 ? (2400 - params.rvrFt) / 1800 : 0)
          )
        )
      : Math.min(
          1.5,
          Math.max(
            0.3,
            (params.catenaryVoltageKv < 21 ? (21 - params.catenaryVoltageKv) / 17 : 0) +
              (params.hydraulicPsi < 2800 ? (2800 - params.hydraulicPsi) / 800 : 0) +
              Math.max(0, (params.bearingTempC - 85) / 40)
          )
        );
  const severity =
    intensity >= 0.95 ? 'Critical' : intensity >= 0.5 ? 'High' : 'Advisory';
  const baseDelay = Math.round(26 + intensity * 44);

  return {
    id: eventId,
    source,
    sourceName:
      source === 'weather'
        ? 'NOAA Terminal Doppler & Rail Mesonet'
        : 'SCADA Traction & ACARS Fleet Diagnostics',
    severity,
    title:
      source === 'weather'
        ? `${severity} Weather Disruption: ${params.crosswindKt} kt Crosswind at ${params.hubCode}`
        : `${severity} Asset-Health Alert at ${params.hubCode}`,
    location: hub.corridor,
    detectedAt: '06:04 PST',
    summary: `Simulated telemetry at ${hub.name} breached operational limits. Start backend (python main.py) for Azure OpenAI gpt-4.1 synthesis, SQLite persistence, and real email/SMS sends.`,
    llmProvider: 'browser-preview-fallback',
    lifecycle: 'Detected',
    selectedOptionId: null,
    simulatedParams: params,
    metrics:
      source === 'weather'
        ? [
            { label: 'Peak Crosswind', value: `${params.crosswindKt} kt`, threshold: '35 kt max', breached: params.crosswindKt > 35 },
            { label: 'Wind Shear Loss', value: `-${params.windShearKt} kt`, threshold: '15 kt max', breached: params.windShearKt > 15 },
            { label: 'Runway Visual Range', value: `${params.rvrFt.toLocaleString()} ft`, threshold: '2,400 ft CAT I', breached: params.rvrFt < 2400 },
            { label: 'Ice Accretion', value: `${params.icingMm.toFixed(1)} mm`, threshold: '4.0 mm max', breached: params.icingMm > 4 },
          ]
        : [
            { label: 'Catenary Voltage', value: `${params.catenaryVoltageKv.toFixed(1)} kV`, threshold: '21.0 kV min', breached: params.catenaryVoltageKv < 21 },
            { label: 'Hydraulic Pressure', value: `${params.hydraulicPsi.toLocaleString()} psi`, threshold: '2,800 psi min', breached: params.hydraulicPsi < 2800 },
            { label: 'Axle Bearing Temp', value: `${params.bearingTempC} °C`, threshold: '85 °C max', breached: params.bearingTempC > 85 },
            { label: 'Ambient Temp', value: `${params.temperatureC} °C`, threshold: 'Operating Envelope', breached: false },
          ],
    impactedServices: [
      {
        id: `${eventId}-FLT-1`,
        code: hub.flightCode,
        mode: 'Flight',
        route: `${params.hubCode} → ORD`,
        origin: params.hubCode,
        destination: 'ORD',
        assetId: 'N842MD (A321neo)',
        scheduledDep: '06:35',
        projectedDelayMin: baseDelay,
        status: baseDelay >= 55 ? 'Grounded' : 'Held',
        passengersCount: 184,
        tightConnections: 26,
        crewStatus: baseDelay >= 55 ? 'Timeout Risk' : 'Margin Tight',
      },
      {
        id: `${eventId}-RAL-1`,
        code: hub.railCode,
        mode: 'Rail',
        route: `${params.hubCode} Express Corridor`,
        origin: params.hubCode,
        destination: 'CEN',
        assetId: 'EMU-204',
        scheduledDep: '06:45',
        projectedDelayMin: Math.round(baseDelay * 0.65),
        status: 'Delayed',
        passengersCount: 210,
        tightConnections: 19,
        crewStatus: 'Legal',
      },
    ],
    impactedPassengers: [
      {
        id: `${eventId}-PAX-1`,
        pnr: 'K7M9PQ',
        name: 'Elena Rostova',
        serviceCode: hub.flightCode,
        mode: 'Flight',
        tier: 'Executive',
        connectionRisk: 'Missed (<20m)',
        specialAssistance: null,
        preferredChannel: 'SMS',
        contact: 'roster-sim://sms-1',
        isRealUser: false,
        recommendedAction: 'Rebook onto protected bank',
      },
      {
        id: `${eventId}-PAX-2`,
        pnr: 'L9P8XC',
        name: 'Priya Nair',
        serviceCode: hub.railCode,
        mode: 'Rail',
        tier: 'Priority',
        connectionRisk: 'Tight (<40m)',
        specialAssistance: null,
        preferredChannel: 'Email',
        contact: 'roster-sim://email-2',
        isRealUser: false,
        recommendedAction: 'Hold connecting rail departure 15 min',
      },
    ],
    impactedCrew: [
      {
        id: `${eventId}-CRW-1`,
        employeeId: 'FLT-2041',
        name: 'Capt. Jordan Hale',
        role: 'Captain',
        assignedService: hub.flightCode,
        dutyRemainingMin: 42,
        legalityStatus: 'At Risk',
        baseLocation: params.hubCode,
        standbyAvailable: true,
      },
      {
        id: `${eventId}-CRW-2`,
        employeeId: 'RAL-1108',
        name: 'Eng. Samuel Brooks',
        role: 'Locomotive Engineer',
        assignedService: hub.railCode,
        dutyRemainingMin: 165,
        legalityStatus: 'Legal',
        baseLocation: params.hubCode,
        standbyAvailable: false,
      },
    ],
    recoveryOptions: [
      {
        id: `${eventId}-OPT-A`,
        label: 'Option A',
        title: `Reserve Crew Swap + Crosswind Re-Slot at ${params.hubCode}`,
        strategyType: 'Asset Swap',
        recommended: true,
        confidence: {
          overall: 92,
          historicalMatch: 94,
          crewBuffer: 90,
          assetReadiness: 91,
          rationale: `Standby crew and spare equipment staged at ${params.hubCode}.`,
        },
        summary: `Replace timing-out crew on ${hub.flightCode} and re-slot air/rail departures.`,
        tradeOffs: {
          netCostUsd: 16400,
          avgDelayMin: Math.round(baseDelay * 0.45),
          connectionsPreservedPct: 91,
          crewCompliancePct: 100,
          cascadeRisk: 'Low',
        },
        pros: ['Preserves 91% of onward connections', '100% crew legality compliance'],
        cons: ['Uses morning standby crew buffer'],
        executionSteps: [
          `Assign ${params.hubCode} standby crew to ${hub.flightCode}`,
          'Re-slot departures onto alternate runway/track',
          'Hold onward connecting gates 15 min',
        ],
        passengerMessagingAngle: 'Protected departure with held connections.',
      },
      {
        id: `${eventId}-OPT-B`,
        label: 'Option B',
        title: `Hold Departures (+${baseDelay}m) & Consolidate Rail Consist`,
        strategyType: 'Consolidation & Reroute',
        recommended: false,
        confidence: {
          overall: 79,
          historicalMatch: 82,
          crewBuffer: 74,
          assetReadiness: 81,
          rationale: 'Lower cost but carries connection miss exposure.',
        },
        summary: 'Hold equipment in place until telemetry stabilizes.',
        tradeOffs: {
          netCostUsd: 8800,
          avgDelayMin: baseDelay,
          connectionsPreservedPct: 66,
          crewCompliancePct: 86,
          cascadeRisk: 'Elevated',
        },
        pros: ['Lowest direct cost'],
        cons: ['34% tight connection exposure'],
        executionSteps: [
          `Hold ${hub.flightCode} and ${hub.railCode}`,
          'Rebook missed connections automatically',
        ],
        passengerMessagingAngle: 'Delay advisory with digital meal voucher.',
      },
    ],
    approvalRecord: null,
    notifications: [],
  };
}

export function buildPreviewNotifications(
  event: FeedEvent,
  option: RecoveryOption
): NotificationRecord[] {
  const nowStr = new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  return event.impactedPassengers.map((pax) => ({
    id: `NTF-${event.id.replace('EVT-', '')}-${pax.pnr}`,
    passengerId: pax.id,
    pnr: pax.pnr,
    passengerName: pax.name,
    serviceCode: pax.serviceCode,
    channel: pax.preferredChannel,
    contact: pax.contact,
    isRealUser: Boolean(pax.isRealUser),
    sentOnce: Boolean(pax.isRealUser),
    deliveryDetail: pax.isRealUser
      ? 'Preview mode: start python main.py to send via SMTP/Twilio once'
      : 'Roster simulation only (no real contact)',
    segment: pax.connectionRisk.startsWith('Missed')
      ? 'Rebooked'
      : pax.connectionRisk.startsWith('Tight')
      ? 'Connection Held'
      : 'Delay Advisory',
    messagePreview: `[Meridian] ${pax.serviceCode} (${pax.pnr}): ${option.label} active — ${pax.recommendedAction}.`,
    status: pax.isRealUser ? 'Delivered' : 'Simulated',
    timestamp: nowStr,
  }));
}
