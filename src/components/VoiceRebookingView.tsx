import React, { useEffect, useRef, useState } from 'react';
import {
  Globe,
  Mic,
  MicOff,
  Phone,
  Send,
  Tablet,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FeedEvent, VoiceRebookSession } from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface VoiceRebookingViewProps {
  event: FeedEvent;
  onRunVoiceRebook: (payload: {
    eventId: string;
    channel: 'Kiosk' | 'Phone';
    language: string;
    transcript: string;
    pnr: string;
  }) => void;
  isProcessing: boolean;
  streamConnected: boolean;
}

const LOCALE_OPTIONS = [
  { code: 'en-US', label: 'English (US)', sample: 'Please rebook my missed connection onto the next available flight or rail transfer.' },
  { code: 'es-ES', label: 'Español (ES)', sample: 'Necesito cambiar mi vuelo perdido al próximo vuelo disponible o al tren expreso.' },
  { code: 'fr-FR', label: 'Français (FR)', sample: 'Bonjour, veuillez réacheminer ma réservation sur le prochain train ou vol protégé.' },
  { code: 'de-DE', label: 'Deutsch (DE)', sample: 'Bitte buchen Sie meinen verpassten Anschluss auf die nächste Verbindung um.' },
  { code: 'ja-JP', label: '日本語 (JP)', sample: '乗り遅れた便を次の優先便または特急列車に振り替えてください。' },
  { code: 'hi-IN', label: 'हिन्दी (IN)', sample: 'कृपया मेरी छूटी हुई कनेक्टिंग फ्लाइट को अगली उपलब्ध ट्रेन या फ्लाइट में रीबुक करें।' },
  { code: 'zh-CN', label: '中文 (CN)', sample: '请帮我把错过的航班改签到下一班联运航班或高铁。' },
] as const;

type SpeechRecognitionInstance = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export const VoiceRebookingView: React.FC<VoiceRebookingViewProps> = ({
  event,
  onRunVoiceRebook,
  isProcessing,
  streamConnected,
}) => {
  const [channel, setChannel] = useState<'Kiosk' | 'Phone'>('Kiosk');
  const [language, setLanguage] = useState<string>('es-ES');
  const [selectedPnr, setSelectedPnr] = useState<string>(
    event.impactedPassengers[0]?.pnr ?? ''
  );
  const [transcript, setTranscript] = useState<string>(LOCALE_OPTIONS[1].sample);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const lastSpokenSessionIdRef = useRef<string | null>(null);

  const sessions: VoiceRebookSession[] = event.voiceSessions ?? [];

  const speakReply = (text: string, langCode: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langCode;
    utterance.rate = 0.98;
    window.speechSynthesis.speak(utterance);
  };

  useEffect(() => {
    if (!autoSpeak || sessions.length === 0) return;
    const newest = sessions[0];
    if (newest.id !== lastSpokenSessionIdRef.current) {
      lastSpokenSessionIdRef.current = newest.id;
      speakReply(newest.replyText, newest.language || language);
    }
  }, [sessions, autoSpeak, language]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleLanguageChange = (nextLang: string) => {
    setLanguage(nextLang);
    const match = LOCALE_OPTIONS.find((l) => l.code === nextLang);
    if (match) {
      setTranscript(match.sample);
    }
  };

  const toggleMicrophone = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicStatus(
        'Voice capture is unavailable in this browser. Type or select a phrase below and submit directly.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = language;
      rec.interimResults = true;
      rec.continuous = false;

      rec.onresult = (ev) => {
        let combined = '';
        for (let i = 0; i < ev.results.length; i += 1) {
          combined += ev.results[i][0].transcript;
        }
        setTranscript(combined.trim());
      };

      rec.onerror = (ev) => {
        setMicStatus(`Microphone notice: ${ev.error}. You can edit the phrase manually below.`);
        setIsListening(false);
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      setMicStatus(`Listening in ${language}...`);
      setIsListening(true);
      rec.start();
    } catch {
      setMicStatus('Unable to start microphone stream. Verify browser mic permissions.');
      setIsListening(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!transcript.trim() || !streamConnected || isProcessing) return;
    onRunVoiceRebook({
      eventId: event.id,
      channel,
      language,
      transcript: transcript.trim(),
      pnr: selectedPnr,
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50">
          05. Multilingual Voice Rebooking Agent (Kiosk & Phone)
        </h1>
        <p className="mt-1 text-sm text-slate-400 max-w-2xl">
          Capture traveler speech in 7 languages via terminal kiosk microphone or phone IVR transcript, execute autonomous intent parsing & PNR rebooking, and respond aloud in the traveler’s language.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6">
          <HoloCard3D intensity="subtle" className="p-5">
            <form onSubmit={handleSubmit} className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-50/10">
            <div className="inline-flex items-center p-1 bg-white/35 border border-slate-50/10 rounded-md">
              <button
                type="button"
                onClick={() => setChannel('Kiosk')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  channel === 'Kiosk' ? 'gloss-primary text-white' : 'text-slate-300 hover:text-slate-50'
                }`}
              >
                <Tablet className="w-3.5 h-3.5" />
                <span>Terminal Kiosk</span>
              </button>
              <button
                type="button"
                onClick={() => setChannel('Phone')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  channel === 'Phone' ? 'gloss-primary text-white' : 'text-slate-300 hover:text-slate-50'
                }`}
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Phone IVR</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setAutoSpeak((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md gloss-secondary text-slate-200 whitespace-nowrap"
            >
              {autoSpeak ? (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{autoSpeak ? 'Spoken Audio Active' : 'Audio Muted'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="voice-lang"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-1.5"
              >
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>Traveler Language</span>
              </label>
              <select
                id="voice-lang"
                value={language}
                onChange={(e) => handleLanguageChange(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                {LOCALE_OPTIONS.map((loc) => (
                  <option key={loc.code} value={loc.code} className="bg-slate-900">
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="voice-pnr"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Passenger Record (PNR)
              </label>
              <select
                id="voice-pnr"
                value={selectedPnr}
                onChange={(e) => setSelectedPnr(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium bg-white/40 border border-slate-50/15 rounded-md text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-400"
              >
                {event.impactedPassengers.map((p) => (
                  <option key={p.id} value={p.pnr} className="bg-slate-900">
                    {p.pnr} · {p.name} ({p.serviceCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="voice-transcript"
                className="text-xs font-medium text-slate-300"
              >
                Live Spoken / Transcribed Request
              </label>
              <button
                type="button"
                onClick={toggleMicrophone}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                  isListening
                    ? 'bg-rose-600/80 border border-rose-400/50 text-white'
                    : 'gloss-secondary text-slate-200'
                }`}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-sky-400" />}
                <span>{isListening ? 'Stop Listening' : 'Speak via Microphone'}</span>
              </button>
            </div>

            <textarea
              id="voice-transcript"
              rows={3}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Speak into microphone or enter traveler request in any language..."
              className="w-full px-3 py-2 text-sm bg-white/35 border border-slate-50/15 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
            {micStatus && <div className="text-xs text-sky-300">{micStatus}</div>}
          </div>

          <div className="pt-2 flex items-center justify-between gap-4 border-t border-slate-50/10">
            <span className="text-xs text-slate-400">
              Updates traveler protection manifest automatically
            </span>
            <button
              type="submit"
              disabled={!streamConnected || isProcessing || !transcript.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold gloss-primary text-white rounded-md disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isProcessing ? 'Processing Rebooking...' : 'Process Voice Rebooking'}</span>
            </button>
          </div>
            </form>
          </HoloCard3D>
        </div>

        {/* Persisted Voice Rebooking Sessions */}
        <div className="lg:col-span-6">
          <HoloCard3D intensity="subtle" className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-50/10 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-50">
              Multilingual Rebooking Log ({sessions.length})
            </h2>
            <span className="text-xs text-slate-400">Event {event.id}</span>
          </div>

          {sessions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No voice rebooking turns recorded yet for {event.id}. Speak or submit a request to trigger the voice rebooking agent.
            </div>
          ) : (
            <div className="divide-y divide-slate-50/[0.07] max-h-[430px] overflow-y-auto">
              {sessions.map((s) => (
                <div key={s.id} className="p-4 space-y-3 hover:bg-slate-50/[0.02]">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-semibold text-sky-300">{s.id}</span>
                      <span className="text-slate-200 font-medium">
                        {s.passengerName} ({s.pnr})
                      </span>
                      <span className="text-slate-400">
                        {s.channel} · {s.detectedLanguage}
                      </span>
                    </div>
                    <span className="font-mono text-emerald-400">{s.rebookedService}</span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="tile-3d p-2.5 rounded-lg">
                      <div className="text-slate-400 mb-0.5">Request ({s.intent})</div>
                      <div className="text-slate-200 leading-relaxed">{s.transcript}</div>
                    </div>
                    <div className="tile-3d p-2.5 rounded-lg bg-sky-950/25 border-sky-400/25 flex flex-col gap-1.5">
                      <div className="text-sky-300 font-medium">
                        Agent Spoken Reply ({s.detectedLanguage})
                      </div>
                      <div className="text-slate-100 leading-relaxed">{s.replyText}</div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-emerald-400">{s.actionTaken}</span>
                        <button
                          type="button"
                          onClick={() => speakReply(s.replyText, s.language)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium gloss-secondary rounded text-slate-200"
                        >
                          <Volume2 className="w-3 h-3 text-sky-400" />
                          <span>Play Audio</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          </HoloCard3D>
        </div>
      </div>
    </div>
  );
};
