import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Lock,
  Mail,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  Volume2,
} from 'lucide-react';
import type {
  ApprovalRecord,
  FeedEvent,
  NotificationRecord,
  RecoveryOption,
  VoiceCallRecord,
} from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface ApprovalAndNotifyViewProps {
  event: FeedEvent;
  selectedOption: RecoveryOption | null;
  approvalRecord: ApprovalRecord | null;
  notifications: NotificationRecord[];
  onApprovePlan: (record: ApprovalRecord) => Promise<void>;
  onResendNotification: (notificationId: string) => Promise<void>;
  onInitiateRecoveryCall: (payload: {
    eventId: string;
    phoneNumber: string;
    countryCode: string;
    language: string;
    pnr: string;
    passengerName: string;
  }) => void;
  onCompleteRecoveryCallSpeech: (payload: {
    callId: string;
    passengerSpeech: string;
    digits?: string;
  }) => void;
  isCallProcessing: boolean;
  /** True from approval until the server confirms the dispatch (or reports an error). */
  isDispatching: boolean;
  streamConnected: boolean;
  onBackToOptions: () => void;
}

type SpeechRecInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const CALL_LOCALES = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'hi-IN', label: 'Hindi (IN)' },
  { code: 'es-ES', label: 'Spanish (ES)' },
  { code: 'fr-FR', label: 'French (FR)' },
  { code: 'de-DE', label: 'German (DE)' },
  { code: 'ja-JP', label: 'Japanese (JP)' },
  { code: 'zh-CN', label: 'Chinese (CN)' },
] as const;

export const ApprovalAndNotifyView: React.FC<ApprovalAndNotifyViewProps> = ({
  event,
  selectedOption,
  approvalRecord,
  notifications,
  onApprovePlan,
  onResendNotification,
  onInitiateRecoveryCall,
  onCompleteRecoveryCallSpeech,
  isCallProcessing,
  isDispatching,
  streamConnected,
  onBackToOptions,
}) => {
  const realPaxWithPhone = useMemo(
    () =>
      event.impactedPassengers.find(
        (p) => p.isRealUser && /\d{10}/.test(p.contact.replace(/\D/g, ''))
      ) ??
      event.impactedPassengers.find((p) => p.isRealUser) ??
      event.impactedPassengers[0],
    [event.impactedPassengers]
  );

  const [callPnr, setCallPnr] = useState<string>(realPaxWithPhone?.pnr ?? '');
  const [callCountryCode, setCallCountryCode] = useState<string>('+91');
  const [callPhone, setCallPhone] = useState<string>(() => {
    const digits = (realPaxWithPhone?.contact ?? '').replace(/\D/g, '');
    // Prefill only from a real traveler on this manifest; never from a number baked into code.
    return digits.length >= 10 ? digits.slice(-10) : '';
  });
  const [callLanguage, setCallLanguage] = useState<string>('en-US');
  const [passengerSpeech, setPassengerSpeech] = useState<string>('');
  const [isListeningMic, setIsListeningMic] = useState<boolean>(false);
  const [micNotice, setMicNotice] = useState<string | null>(null);
  const [autoSpeakCall, setAutoSpeakCall] = useState<boolean>(true);

  const recognitionRef = useRef<SpeechRecInstance | null>(null);
  const voiceCalls: VoiceCallRecord[] = event.voiceCalls ?? [];
  const latestCall = voiceCalls[0] ?? null;
  // Keyed by call id + status and seeded with what is already on screen: opening this tab used to
  // replay the latest call's prompt or confirmation every time.
  const callSpeechKey = (c: VoiceCallRecord | null) => (c ? `${c.id}:${c.callStatus}` : null);
  const lastSpokenCallKeyRef = useRef<string | null>(callSpeechKey(latestCall));

  const [ttsNotice, setTtsNotice] = useState<string | null>(null);
  const ttsTimersRef = useRef<number[]>([]);

  useEffect(() => {
    // Ask the browser to load its voice list now so a matching voice is ready for the first call.
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.getVoices();
  }, []);

  const clearTtsTimers = () => {
    ttsTimersRef.current.forEach((t) => window.clearTimeout(t));
    ttsTimersRef.current = [];
  };

  const pickVoice = (langCode: string): SpeechSynthesisVoice | undefined => {
    const voices = window.speechSynthesis.getVoices();
    const base = langCode.split('-')[0].toLowerCase();
    return (
      voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(base))
    );
  };

  const speakTts = (text: string, langCode: string) => {
    if (typeof window === 'undefined' || !text) return;
    if (!('speechSynthesis' in window)) {
      setTtsNotice('Speech playback is not supported in this browser. Use Microsoft Edge or Google Chrome.');
      return;
    }
    const synth = window.speechSynthesis;
    clearTtsTimers();
    if (synth.speaking || synth.pending) synth.cancel();

    const voice = pickVoice(langCode);
    // The voice list loads lazily, so an empty list only means "not loaded yet".
    const voicesLoaded = synth.getVoices().length > 0;
    const voiceNote = voice
      ? `voice: ${voice.name}`
      : voicesLoaded
        ? `no ${langCode} voice is installed, so the browser's default voice is used`
        : "browser's default voice";
    // Chromium drops an utterance queued in the same tick as cancel() and can cut off long
    // utterances, so speak sentence by sentence after a short pause.
    const sentences = text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    let started = false;

    ttsTimersRef.current.push(
      window.setTimeout(() => {
        synth.resume();
        sentences.forEach((sentence, i) => {
          const utt = new SpeechSynthesisUtterance(sentence);
          utt.lang = langCode;
          utt.rate = 0.98;
          if (voice) utt.voice = voice;
          utt.onstart = () => {
            if (started) return;
            started = true;
            setTtsNotice(
              `Speaking now (${voiceNote}). If you hear nothing, this device's audio output is not reaching your speakers.`
            );
          };
          utt.onerror = (ev) => {
            if (ev.error === 'interrupted' || ev.error === 'canceled') return;
            setTtsNotice(
              ev.error === 'not-allowed'
                ? 'The browser blocked automatic speech. Click "Replay Alternatives TTS" to hear it.'
                : `Speech playback failed (${ev.error}). Click "Replay Alternatives TTS" to retry.`
            );
          };
          if (i === sentences.length - 1) {
            utt.onend = () => setTtsNotice('Finished speaking. Click "Replay Alternatives TTS" to hear it again.');
          }
          synth.speak(utt);
        });
      }, 120)
    );
    ttsTimersRef.current.push(
      window.setTimeout(() => {
        if (!started) {
          setTtsNotice('Speech did not start. Click "Replay Alternatives TTS" to play it.');
        }
      }, 8000)
    );
  };

  useEffect(() => {
    const key = callSpeechKey(latestCall);
    if (!latestCall || key === lastSpokenCallKeyRef.current) return;
    lastSpokenCallKeyRef.current = key;
    if (!autoSpeakCall) return;
    const lang = latestCall.language || callLanguage;
    if (latestCall.callStatus === 'Rebooked') {
      if (latestCall.confirmationSpeech) speakTts(latestCall.confirmationSpeech, lang);
    } else if (latestCall.callStatus === 'Awaiting Clear Choice') {
      const options = latestCall.alternatives
        .map((a) => `Say ${a.index} for ${a.serviceCode}.`)
        .join(' ');
      speakTts(`Sorry, I did not catch your choice. ${options}`, lang);
    } else if (latestCall.callStatus === 'Speaking Alternatives' || latestCall.callStatus.startsWith('Ringing')) {
      speakTts(latestCall.spokenPrompt, lang);
    }
  }, [latestCall, autoSpeakCall, callLanguage]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      ttsTimersRef.current.forEach((t) => window.clearTimeout(t));
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (!realPaxWithPhone) return;
    setCallPnr(realPaxWithPhone.pnr);
    const contact = realPaxWithPhone.contact.trim();
    if (contact.startsWith('+91')) setCallCountryCode('+91');
    else if (contact.startsWith('+44')) setCallCountryCode('+44');
    else if (contact.startsWith('+1')) setCallCountryCode('+1');
    const digits = contact.replace(/\D/g, '');
    if (digits.length >= 10) {
      setCallPhone(digits.slice(-10));
    }
  }, [event.id, realPaxWithPhone]);

  const handleSelectCallPassenger = (pnrValue: string) => {
    setCallPnr(pnrValue);
    const pax = event.impactedPassengers.find((p) => p.pnr === pnrValue);
    if (pax) {
      const contact = pax.contact.trim();
      if (contact.startsWith('+91')) setCallCountryCode('+91');
      else if (contact.startsWith('+44')) setCallCountryCode('+44');
      else if (contact.startsWith('+1')) setCallCountryCode('+1');
      const digits = contact.replace(/\D/g, '');
      if (digits.length >= 10) {
        setCallPhone(digits.slice(-10));
      }
    }
  };

  const toggleCallSpeechMic = () => {
    if (isListeningMic) {
      recognitionRef.current?.stop();
      setIsListeningMic(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMicNotice('Speech capture is unavailable in this browser. Use Microsoft Edge or Google Chrome, or type the reply below.');
      return;
    }
    if (!window.isSecureContext) {
      setMicNotice(
        `The browser blocks the microphone on ${window.location.origin} because it is not HTTPS or localhost. ` +
          'Open the app at http://localhost on the machine running it, or add this address to ' +
          '"Insecure origins treated as secure" in edge://flags (or chrome://flags) on this computer and restart the browser. ' +
          'You can also type the reply below.'
      );
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = latestCall?.language || callLanguage;
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          combined += ev.results[i][0].transcript;
        }
        setPassengerSpeech(combined.trim());
      };
      rec.onerror = (ev) => {
        const reasons: Record<string, string> = {
          'audio-capture':
            'No working microphone was found. Plug one in, check that Windows Settings > Privacy > Microphone allows apps and the browser, and close other apps using it.',
          'not-allowed':
            'Microphone permission was denied. Click the lock or camera icon in the address bar, allow the microphone for this site, and try again.',
          'service-not-allowed':
            'Microphone permission was denied. Click the lock or camera icon in the address bar, allow the microphone for this site, and try again.',
          network:
            "The browser's speech recognition service could not be reached. It needs internet access; a lab or office firewall may be blocking it.",
          'no-speech': 'No speech was heard. Click the mic button and speak clearly within a few seconds.',
          aborted: 'Listening stopped before any speech was captured.',
          'language-not-supported': 'Speech recognition does not support the selected call language in this browser.',
        };
        setMicNotice(
          `${reasons[ev.error] ?? `Microphone error: ${ev.error}.`} You can also type the reply below.`
        );
        setIsListeningMic(false);
      };
      rec.onend = () => {
        setIsListeningMic(false);
      };
      recognitionRef.current = rec;
      setMicNotice('Listening for passenger choice...');
      setIsListeningMic(true);
      rec.start();
    } catch {
      setMicNotice('Unable to access microphone. Verify browser permissions.');
      setIsListeningMic(false);
    }
  };

  const [controllerName, setControllerName] = useState('A. Mercer (Duty Operations Lead)');
  const [dispatchNote, setDispatchNote] = useState(
    'Verified runway/track capacity and standby crew coverage. Authorized once-only real traveler notifications.'
  );
  const [slotCleared, setSlotCleared] = useState(true);
  const [crewVerified, setCrewVerified] = useState(true);
  const [stationReady, setStationReady] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [channelFilter, setChannelFilter] = useState<'all' | 'SMS' | 'WhatsApp' | 'Push' | 'Email'>('all');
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
        <h2 className="text-lg font-semibold text-slate-50">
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
    if (!allChecklistConfirmed || !controllerName.trim() || isSubmitting || isDispatching) return;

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
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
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
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-5 border-b border-slate-50/10">
              <div>
                <div className="text-xs text-slate-400">
                  Pending Controller Sign-Off · {selectedOption.label} ({selectedOption.strategyType})
                </div>
                <h2 className="mt-1 text-lg font-semibold text-slate-50">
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
                  <div className="mt-0.5 text-base font-mono font-semibold text-slate-50 tabular-nums">
                    ${selectedOption.tradeOffs.netCostUsd.toLocaleString()}
                  </div>
                </div>
                <div className="tile-3d rounded-lg px-3 py-2">
                  <div className="text-slate-400">Avg Delay</div>
                  <div className="mt-0.5 text-base font-mono font-semibold text-slate-50 tabular-nums">
                    +{selectedOption.tradeOffs.avgDelayMin}m
                  </div>
                </div>
              </div>
            </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Required Pre-Dispatch Checklist */}
            <div className="lg:col-span-6 space-y-3">
              <h3 className="text-sm font-semibold text-slate-50 flex items-center gap-2">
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
                    className="mt-0.5 h-4 w-4 rounded border-slate-50/25 bg-white/40 text-sky-500 focus:ring-sky-400"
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
                    className="mt-0.5 h-4 w-4 rounded border-slate-50/25 bg-white/40 text-sky-500 focus:ring-sky-400"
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
                    className="mt-0.5 h-4 w-4 rounded border-slate-50/25 bg-white/40 text-sky-500 focus:ring-sky-400"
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
                  className="w-full px-3 py-2 text-sm bg-white/35 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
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
                  className="w-full px-3 py-2 text-sm bg-white/35 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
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
                  disabled={!allChecklistConfirmed || !controllerName.trim() || isSubmitting || isDispatching}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium gloss-primary text-white rounded-md disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>{isSubmitting || isDispatching ? 'Dispatching...' : 'Approve & Send Notifications'}</span>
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
                  <div className="text-sm font-semibold text-slate-50">
                    Recovery Plan Approved & Recorded — {approvalRecord.optionTitle}
                  </div>
                  <div className="mt-1 text-xs text-slate-300">
                    Authorized by{' '}
                    <span className="font-medium text-slate-50">{approvalRecord.approvedBy}</span> at{' '}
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
                  <div className="font-mono font-semibold text-slate-50 tabular-nums">
                    {notifications.length}
                  </div>
                </div>
              </div>
            </div>
          </HoloCard3D>

          {/* Traveler Notifications Console */}
          <HoloCard3D intensity="subtle" className="overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-50/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-sm font-semibold text-slate-50">
                  Traveler Notification Delivery Log
                </h2>

                <div className="inline-flex items-center p-1 bg-white/35 border border-slate-50/10 rounded-md">
                  {(['all', 'SMS', 'WhatsApp', 'Push', 'Email'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setChannelFilter(ch)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                        channelFilter === ch
                          ? 'bg-slate-50/15 text-slate-50 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                          : 'text-slate-400 hover:text-slate-50'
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
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-white/35 border border-slate-50/10 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-50/10 bg-white/25 text-xs font-medium text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">PNR & Traveler</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Channel & Contact</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Segment</th>
                    <th className="py-2.5 px-3">Message Content</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Delivery State</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Send-Once Guard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50/[0.06] text-sm">
                  {filteredNotifications.map((item) => {
                    const lockedOnce = Boolean(item.isRealUser && item.sentOnce);
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/[0.04] transition-colors">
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
                            ) : item.channel === 'WhatsApp' ? (
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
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

          {/* Post-Notification Outbound Recovery Call (TTS Alternatives + STT Rebooking) */}
          <HoloCard3D intensity="subtle" className="p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-50/10">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-50">
                  <PhoneCall className="w-4 h-4 text-sky-400" />
                  <span>Post-Notification Recovery Voice Call (TTS & Speech-to-Text)</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Place an automated follow-up call after notifications are sent, speak the available alternatives via Text-to-Speech, capture the traveler&apos;s spoken preference via Speech-to-Text, and complete rebooking.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAutoSpeakCall((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md gloss-secondary text-slate-200 whitespace-nowrap self-start"
              >
                <Volume2 className={`w-3.5 h-3.5 ${autoSpeakCall ? 'text-emerald-400' : 'text-slate-400'}`} />
                <span>{autoSpeakCall ? 'Auto TTS Audio On' : 'TTS Muted'}</span>
              </button>
            </div>

            {/* Call Dialer Bar */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label
                  htmlFor="call-pax-select"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Affected Traveler
                </label>
                <select
                  id="call-pax-select"
                  value={callPnr}
                  onChange={(e) => handleSelectCallPassenger(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {event.impactedPassengers.map((p) => (
                    <option key={p.id} value={p.pnr} className="bg-slate-900">
                      {p.pnr} · {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="call-country-code"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Country Code
                </label>
                <select
                  id="call-country-code"
                  value={callCountryCode}
                  onChange={(e) => setCallCountryCode(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                >
                  <option value="+1" className="bg-slate-900">+1 (US/CA)</option>
                  <option value="+91" className="bg-slate-900">+91 (IN)</option>
                  <option value="+44" className="bg-slate-900">+44 (UK)</option>
                </select>
              </div>

              <div className="md:col-span-3">
                <label
                  htmlFor="call-phone-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Real-Time Phone Number
                </label>
                <input
                  id="call-phone-input"
                  type="tel"
                  value={callPhone}
                  onChange={(e) => setCallPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 text-xs font-mono bg-white/40 border border-slate-50/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="call-lang-select"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Call Language
                </label>
                <select
                  id="call-lang-select"
                  value={callLanguage}
                  onChange={(e) => setCallLanguage(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
                >
                  {CALL_LOCALES.map((loc) => (
                    <option key={loc.code} value={loc.code} className="bg-slate-900">
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <button
                  type="button"
                  disabled={!streamConnected || isCallProcessing || !callPhone.trim()}
                  onClick={() => {
                    const matched = event.impactedPassengers.find((p) => p.pnr === callPnr);
                    setPassengerSpeech('');
                    onInitiateRecoveryCall({
                      eventId: event.id,
                      phoneNumber: callPhone.trim(),
                      countryCode: callCountryCode,
                      language: callLanguage,
                      pnr: callPnr || matched?.pnr || 'PRIORITY',
                      passengerName: matched?.name || 'Traveler',
                    });
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold gloss-primary text-white rounded-md disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>{isCallProcessing ? 'Calling...' : 'Place Call'}</span>
                </button>
              </div>
            </div>

            {/* Active Outbound Call Session (TTS Spoken Alternatives + STT Rebooking) */}
            {latestCall && (
              // Kept flat (no 3D lift): the lifted tile-3d card's perspective-projected box covered
              // the Place Call button above it on 1366-1440px wide screens.
              <div className="tile-3d rounded-xl p-4 space-y-4" style={{ transform: 'none' }}>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-50/10 text-xs">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-mono font-semibold text-sky-300">{latestCall.id}</span>
                    <span className="font-medium text-slate-50">
                      {latestCall.passengerName} ({latestCall.pnr})
                    </span>
                    <span className="font-mono text-slate-300">{latestCall.phoneNumber}</span>
                    <span className="text-slate-400">· {latestCall.callMode}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={`font-semibold ${
                        latestCall.callStatus === 'Rebooked'
                          ? 'text-emerald-400'
                          : 'text-sky-300'
                      }`}
                    >
                      {latestCall.callStatus}
                    </span>
                    <button
                      type="button"
                      onClick={() => speakTts(latestCall.spokenPrompt, latestCall.language)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium gloss-secondary rounded text-slate-200 whitespace-nowrap"
                    >
                      <Volume2 className="w-3 h-3 text-sky-400" />
                      <span>Replay Alternatives TTS</span>
                    </button>
                  </div>
                </div>

                <div className="text-xs text-slate-300">
                  <span className="text-slate-400">Call Dispatch Status: </span>
                  <span>{latestCall.statusDetail}</span>
                </div>
                {ttsNotice && (
                  <div role="status" aria-live="polite" className="text-xs text-sky-300">
                    {ttsNotice}
                  </div>
                )}

                {/* Spoken TTS Script */}
                <div className="p-3 rounded-lg bg-white/35 border border-slate-50/10 text-xs space-y-1">
                  <div className="text-sky-300 font-medium">Spoken Outbound Prompt (TTS)</div>
                  <div className="text-slate-200 leading-relaxed">{latestCall.spokenPrompt}</div>
                </div>

                {/* Spoken Alternatives Cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {latestCall.alternatives.map((alt) => {
                    const isChosen = latestCall.selectedAlternative === alt.label;
                    return (
                      <div
                        key={alt.index}
                        className={`tile-3d rounded-lg p-3 text-xs space-y-1 ${
                          isChosen ? 'border-emerald-400/60 bg-emerald-500/15' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-sky-300">{alt.label}</span>
                          <span className="text-slate-400">{alt.delayLabel}</span>
                        </div>
                        <div className="font-medium text-slate-50 leading-snug">{alt.title}</div>
                        <div className="font-mono text-emerald-400">{alt.serviceCode}</div>
                      </div>
                    );
                  })}
                </div>

                {/* STT Capture & Confirm Rebooking */}
                {latestCall.callStatus !== 'Rebooked' ? (
                  <div className="pt-2 border-t border-slate-50/10 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-200">
                        Passenger Spoken Response (Speech-to-Text)
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={toggleCallSpeechMic}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                            isListeningMic
                              ? 'bg-rose-600/80 border border-rose-400/50 text-white'
                              : 'gloss-secondary text-slate-200'
                          }`}
                        >
                          {isListeningMic ? (
                            <MicOff className="w-3.5 h-3.5" />
                          ) : (
                            <Mic className="w-3.5 h-3.5 text-sky-400" />
                          )}
                          <span>
                            {isListeningMic ? 'Stop Listening' : 'Speak Choice via Mic (STT)'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {micNotice && <div className="text-xs text-sky-300">{micNotice}</div>}

                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={passengerSpeech}
                        onChange={(e) => setPassengerSpeech(e.target.value)}
                        placeholder='Speak into mic or enter passenger reply (e.g. "Rebook me on Alternative 1")'
                        className="flex-1 px-3 py-2 text-xs bg-white/40 border border-slate-50/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                      />
                      <button
                        type="button"
                        disabled={!streamConnected || isCallProcessing || !passengerSpeech.trim()}
                        onClick={() =>
                          onCompleteRecoveryCallSpeech({
                            callId: latestCall.id,
                            passengerSpeech: passengerSpeech.trim(),
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold gloss-primary text-white rounded-md disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirm Speech Rebooking</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-lg bg-emerald-950/30 border border-emerald-400/35 text-xs space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-emerald-300">
                        Rebooked via Voice Call · {latestCall.selectedAlternative} ({latestCall.rebookedService})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          speakTts(latestCall.confirmationSpeech, latestCall.language)
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium gloss-secondary rounded text-slate-200"
                      >
                        <Volume2 className="w-3 h-3 text-emerald-400" />
                        <span>Play Confirmation TTS</span>
                      </button>
                    </div>
                    <div className="text-slate-300">
                      Passenger Speech (STT): &ldquo;{latestCall.passengerSpeech}&rdquo;
                    </div>
                    <div className="text-slate-100 leading-relaxed">
                      Spoken Confirmation (TTS): &ldquo;{latestCall.confirmationSpeech}&rdquo;
                    </div>
                  </div>
                )}
              </div>
            )}
          </HoloCard3D>
        </>
      )}
    </div>
  );
};
