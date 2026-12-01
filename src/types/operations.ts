export type AppView = 'landing' | 'console';

export type WorkflowStage =
  | 'feed'
  | 'impact'
  | 'recovery'
  | 'approval'
  | 'voice'
  | 'vision'
  | 'work_orders';

export type FeedSourceType = 'weather' | 'asset_health';

export type EventSeverity = 'Critical' | 'High' | 'Advisory';

export type EventLifecycleStatus =
  | 'Detected'
  | 'Under Review'
  | 'Plan Selected'
  | 'Approved & Notified';

export interface TelemetryMetric {
  label: string;
  value: string;
  threshold: string;
  breached: boolean;
}

export interface WeatherTelemetryParams {
  hubCode: 'DEN' | 'ORD' | 'EWR' | 'SEA' | 'BOS';
  crosswindKt: number;
  windShearKt: number;
  rvrFt: number;
  icingMm: number;
  temperatureC: number;
  catenaryVoltageKv: number;
  hydraulicPsi: number;
  bearingTempC: number;
}

export interface StationState extends WeatherTelemetryParams {
  id: string;
  hubName: string;
  updatedAt: string;
}

export interface ImpactedService {
  id: string;
  code: string;
  mode: 'Flight' | 'Rail';
  route: string;
  origin: string;
  destination: string;
  assetId: string;
  scheduledDep: string;
  projectedDelayMin: number;
  status: 'Held' | 'Delayed' | 'Reroute Required' | 'Grounded';
  passengersCount: number;
  tightConnections: number;
  crewStatus: 'Legal' | 'Margin Tight' | 'Timeout Risk';
}

export interface ImpactedPassenger {
  id: string;
  pnr: string;
  name: string;
  serviceCode: string;
  mode: 'Flight' | 'Rail';
  tier: 'Executive' | 'Priority' | 'Standard';
  connectionRisk: 'Missed (<20m)' | 'Tight (<40m)' | 'Direct / Safe';
  specialAssistance: string | null;
  preferredChannel: 'SMS' | 'WhatsApp' | 'Push' | 'Email';
  contact: string;
  isRealUser?: boolean;
  recommendedAction: string;
}

export interface NewRealPassengerPayload {
  name: string;
  pnr: string;
  serviceCode: string;
  mode: 'Flight' | 'Rail';
  tier: 'Executive' | 'Priority' | 'Standard';
  connectionRisk: 'Missed (<20m)' | 'Tight (<40m)' | 'Direct / Safe';
  preferredChannel: 'SMS' | 'WhatsApp' | 'Push' | 'Email';
  contact: string;
  specialAssistance?: string | null;
  recommendedAction?: string;
}

export interface ImpactedCrew {
  id: string;
  employeeId: string;
  name: string;
  role: 'Captain' | 'First Officer' | 'Cabin Lead' | 'Locomotive Engineer' | 'Conductor';
  assignedService: string;
  dutyRemainingMin: number;
  legalityStatus: 'Legal' | 'At Risk' | 'Exceeds Limit';
  baseLocation: string;
  standbyAvailable: boolean;
}

export interface ConfidenceBreakdown {
  overall: number;
  historicalMatch: number;
  crewBuffer: number;
  assetReadiness: number;
  rationale: string;
}

export interface RecoveryOption {
  id: string;
  label: string;
  title: string;
  strategyType: 'Asset Swap' | 'Consolidation & Reroute' | 'Interline & Reserve Callout';
  recommended: boolean;
  confidence: ConfidenceBreakdown;
  summary: string;
  tradeOffs: {
    netCostUsd: number;
    avgDelayMin: number;
    connectionsPreservedPct: number;
    crewCompliancePct: number;
    cascadeRisk: 'Low' | 'Moderate' | 'Elevated';
  };
  pros: string[];
  cons: string[];
  executionSteps: string[];
  passengerMessagingAngle: string;
}

export interface NotificationRecord {
  id: string;
  passengerId: string;
  pnr: string;
  passengerName: string;
  serviceCode: string;
  channel: 'SMS' | 'WhatsApp' | 'Push' | 'Email';
  contact: string;
  isRealUser?: boolean;
  sentOnce?: boolean;
  deliveryDetail?: string;
  segment: 'Rebooked' | 'Connection Held' | 'Delay Advisory';
  messagePreview: string;
  status: 'Queued' | 'Sent' | 'Delivered' | 'Simulated' | 'Failed / Config Required';
  timestamp: string;
}

export interface ApprovalRecord {
  eventId: string;
  optionId: string;
  optionTitle: string;
  approvedBy: string;
  approvedAt: string;
  dispatchNote: string;
  checklistConfirmed: {
    slotAndTrackCleared: boolean;
    crewLegalityVerified: boolean;
    gateAndPlatformReady: boolean;
  };
}

export interface FeedEvent {
  id: string;
  source: FeedSourceType;
  sourceName: string;
  severity: EventSeverity;
  title: string;
  location: string;
  detectedAt: string;
  summary: string;
  metrics: TelemetryMetric[];
  simulatedParams: WeatherTelemetryParams;
  llmProvider?: string;
  lifecycle: EventLifecycleStatus;
  selectedOptionId: string | null;
  impactedServices: ImpactedService[];
  impactedPassengers: ImpactedPassenger[];
  impactedCrew: ImpactedCrew[];
  recoveryOptions: RecoveryOption[];
  approvalRecord: ApprovalRecord | null;
  notifications: NotificationRecord[];
  voiceSessions?: VoiceRebookSession[];
  voiceCalls?: VoiceCallRecord[];
  visionScans?: VisionCrowdScan[];
  workOrders?: WorkOrderRecord[];
}

export interface VoiceCallAlternative {
  index: string;
  label: string;
  optionLabel: string;
  title: string;
  serviceCode: string;
  delayLabel: string;
}

export interface VoiceCallRecord {
  id: string;
  eventId: string;
  passengerId?: string | null;
  pnr: string;
  passengerName: string;
  phoneNumber: string;
  language: string;
  callMode: string;
  providerCallSid?: string;
  callStatus: string;
  statusDetail: string;
  alternatives: VoiceCallAlternative[];
  spokenPrompt: string;
  passengerSpeech: string;
  selectedAlternative: string;
  rebookedService: string;
  confirmationSpeech: string;
  createdAt: string;
}

/** Outcome of the console's own voice rebooking request, shown on the Voice Rebooking screen. */
export interface VoiceNotice {
  kind: 'success' | 'error';
  text: string;
  /** Incident the request was made for; the notice is only shown on that incident. */
  eventId?: string;
}

export interface VoiceRebookSession {
  id: string;
  eventId: string;
  channel: 'Kiosk' | 'Phone';
  language: string;
  detectedLanguage: string;
  pnr: string;
  passengerName: string;
  transcript: string;
  intent: string;
  rebookedService: string;
  replyText: string;
  actionTaken: string;
  llmProvider?: string;
  createdAt: string;
}

export interface VisionCrowdScan {
  id: string;
  eventId: string;
  zoneName: string;
  estimatedHeadcount: number;
  densityPct: number;
  congestionLevel: 'Clear' | 'Moderate' | 'Crowded' | 'Critical';
  queueWaitMin: number;
  alternateZone: string;
  reroutePlan: string;
  signageDirective: string;
  waitReductionMin: number;
  observations: string;
  analyzerSource: string;
  createdAt: string;
}

export interface WorkOrderRecord {
  id: string;
  eventId: string;
  assetId: string;
  subsystem: string;
  priority: 'P1 - Critical' | 'P2 - High' | string;
  title: string;
  description: string;
  assignedCrew: string;
  repairWindowMin: number;
  repairWindowLabel: string;
  partsRequired: string[];
  status: 'Dispatched' | 'In Progress' | 'Completed';
  createdByAgent: string;
  createdAt: string;
}

export interface AgentStreamEntry {
  id: string;
  agent: string;
  label: string;
  status: 'running' | 'completed' | 'error';
  message: string;
  tokenBuffer: string;
  timestamp: string;
}
