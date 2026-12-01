import React, { useState } from 'react';
import { ArrowRight, Plane, Radio, ShieldCheck, TrainFront } from 'lucide-react';
import { HoloCard3D } from './HoloCard3D';
import { HexawareBrandMark } from './HexawareBrandMark';
import { APP_NAME, APP_TAGLINE, BackOnTrackLogo } from './BackOnTrackLogo';

interface LandingPageProps {
  onEnterConsole: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onEnterConsole }) => {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [aviationImgFailed, setAviationImgFailed] = useState(false);
  const [railImgFailed, setRailImgFailed] = useState(false);

  return (
    <div className="min-h-screen ops-ambient-canvas text-slate-50 flex flex-col">
      {/* Top Header: 3-Zone Brand Contract */}
      <header className="border-b border-[#B9C9E2]/50 bg-[#F7FAFF]/85 backdrop-blur-xl sticky top-0 z-30">
        <div className="max-w-[1200px] mx-auto h-16 px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <a
              href="#top"
              className="whitespace-nowrap shrink-0 flex items-center"
              aria-label="BackOnTrack Home"
            >
              <BackOnTrackLogo size="sm" />
            </a>
            {/* Shown only where it fits beside the nav, so narrow screens keep their original header */}
            <span className="hidden min-[900px]:flex items-center">
              <HexawareBrandMark tone="white" compact />
            </span>
          </div>

          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
            aria-label="Primary Navigation"
          >
            <a
              href="#workflow"
              className="hover:text-[#0A8FAA] transition-colors whitespace-nowrap shrink-0"
            >
              Workflow
            </a>
            <a
              href="#corridors"
              className="hover:text-[#0A8FAA] transition-colors whitespace-nowrap shrink-0"
            >
              Air & Rail
            </a>
            <a
              href="#capabilities"
              className="hover:text-[#0A8FAA] transition-colors whitespace-nowrap shrink-0"
            >
              Autonomous Desks
            </a>
          </nav>

          <button
            type="button"
            onClick={onEnterConsole}
            className="px-4 py-2 text-xs font-semibold rounded-md gloss-primary text-white whitespace-nowrap shrink-0"
          >
            Enter Console
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1">
        {/* Hero Split with Floating 3D Operations Visual Card */}
        <section className="max-w-[1200px] mx-auto px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="text-xs font-semibold text-[#0A8FAA] tracking-wide">
                {APP_NAME} · Hexaware Hackathon Operations Console
              </div>
              <h1
                className="font-semibold tracking-tight text-slate-50 leading-[1.12]"
                style={{
                  fontSize: 'clamp(2.2rem, 3.5vw, 3.35rem)',
                  textWrap: 'balance',
                }}
              >
                {APP_TAGLINE}
              </h1>
              <p className="text-base font-light text-slate-300 leading-relaxed max-w-xl">
                Resolve transit and flight disruptions before they cascade. Detect weather and asset-health threshold breaches in real time, inspect impacted flights, rail consists, travelers, and crew legality, compare ranked recovery plans, and dispatch verified alerts plus live recovery calls upon controller sign-off.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onEnterConsole}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold rounded-md gloss-primary text-white transition-all whitespace-nowrap shrink-0"
                >
                  <span>Enter Operations Console</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#workflow"
                  className="inline-flex items-center gap-2 px-5 py-3 text-sm font-medium rounded-md gloss-secondary text-slate-50 transition-all whitespace-nowrap shrink-0"
                >
                  <span>Review 4-Stage Flow</span>
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HoloCard3D intensity="strong" className="overflow-hidden p-2">
                <div className="relative aspect-[16/10] w-full rounded-lg overflow-hidden bg-[#F7FAFF] border border-[#B9C9E2]/50">
                  {!heroImgFailed ? (
                    <img
                      src="/src/assets/images/hero_operations_center_1795811017697.jpg"
                      alt="Multimodal air and rail operations control center monitoring corridor disruptions"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Radio className="w-12 h-12 text-[#0A8FAA]" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#F7FAFF]/95 via-[#EEF4FD]/30 to-transparent pointer-events-none" />
                  <div className="absolute inset-x-3 bottom-3 grid grid-cols-3 gap-2.5">
                    <div className="tile-3d rounded-lg px-3 py-2 text-xs">
                      <div className="text-slate-500">Detection</div>
                      <div className="font-mono font-semibold text-[#0A8FAA]">Live Telemetry</div>
                    </div>
                    <div className="tile-3d rounded-lg px-3 py-2 text-xs">
                      <div className="text-slate-500">Recovery</div>
                      <div className="font-mono font-semibold text-slate-50">Ranked Plans</div>
                    </div>
                    <div className="tile-3d rounded-lg px-3 py-2 text-xs">
                      <div className="text-slate-500">Dispatch</div>
                      <div className="font-mono font-semibold text-[#A86A00]">Voice & Alerts</div>
                    </div>
                  </div>
                </div>
              </HoloCard3D>
            </div>
          </div>
        </section>

        {/* Grounded 4-Stage Workflow */}
        <section
          id="workflow"
          className="max-w-[1200px] mx-auto px-6 py-12 border-t border-[#B9C9E2]/45"
        >
          <div className="max-w-2xl mb-10">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-50">
              Four-Stage Operational Workflow
            </h2>
            <p className="mt-2 text-sm font-light text-slate-500">
              Every stage maps directly to live autonomous pipeline execution, single-send traveler dispatch, and spoken recovery confirmation.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <HoloCard3D className="p-5 space-y-2.5 h-full">
              <div className="font-mono text-xs text-[#0A8FAA]">01. Detection</div>
              <h3 className="text-base font-semibold text-slate-50">
                Weather & Asset Simulator
              </h3>
              <p className="text-xs font-light text-slate-300 leading-relaxed">
                Adjust crosswind, wind shear, RVR visibility, icing, catenary voltage, or hydraulic pressure to trigger threshold breaches dynamically.
              </p>
            </HoloCard3D>

            <HoloCard3D className="p-5 space-y-2.5 h-full">
              <div className="font-mono text-xs text-[#0A8FAA]">02. Impact</div>
              <h3 className="text-base font-semibold text-slate-50">
                Flights, Rail, Crew & Travelers
              </h3>
              <p className="text-xs font-light text-slate-300 leading-relaxed">
                Inspect delayed flights and rail consists, at-risk connections, crew FDP/HOS limits, and add verified traveler contacts.
              </p>
            </HoloCard3D>

            <HoloCard3D className="p-5 space-y-2.5 h-full">
              <div className="font-mono text-xs text-[#0A8FAA]">03. Recovery</div>
              <h3 className="text-base font-semibold text-slate-50">
                Autonomous Recovery Plans
              </h3>
              <p className="text-xs font-light text-slate-300 leading-relaxed">
                Stream live multi-agent analysis and compare recovery options by confidence score, net cost, delay, and cascade risk.
              </p>
            </HoloCard3D>

            <HoloCard3D className="p-5 space-y-2.5 h-full">
              <div className="font-mono text-xs text-[#0A8FAA]">04. Dispatch</div>
              <h3 className="text-base font-semibold text-slate-50">
                Approval, Alerts & Voice Call
              </h3>
              <p className="text-xs font-light text-slate-300 leading-relaxed">
                Verify clearances, send single-delivery alerts, and place outbound recovery calls with spoken options and live speech rebooking.
              </p>
            </HoloCard3D>
          </div>
        </section>

        {/* Grounded Domain Visuals: Air & Rail */}
        <section
          id="corridors"
          className="max-w-[1200px] mx-auto px-6 py-12 border-t border-[#B9C9E2]/45"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            <HoloCard3D className="overflow-hidden flex flex-col">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#EEF4FD] relative">
                {!aviationImgFailed ? (
                  <img
                    src="/src/assets/images/aviation_gate_storm_1795811031722.jpg"
                    alt="Airport control tower monitoring runway storm conditions and taxiing aircraft"
                    referrerPolicy="no-referrer"
                    onError={() => setAviationImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <Plane className="w-10 h-10 text-[#1D86FF]" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#F7FAFF]/85 via-transparent to-transparent pointer-events-none" />
              </div>
              <div className="p-5 space-y-2 flex-1">
                <div className="flex items-center gap-2 text-xs text-[#0A8FAA] font-medium">
                  <Plane className="w-3.5 h-3.5" />
                  <span>Airfield Weather & Fleet Health</span>
                </div>
                <h3 className="text-lg font-semibold text-slate-50">
                  Runway Crosswind, RVR & Hydraulic Telemetry
                </h3>
                <p className="text-sm font-light text-slate-300 leading-relaxed">
                  Monitor Terminal Doppler crosswind shear, low-visibility RVR limits, and aircraft hydraulic faults to protect flight crew legality windows.
                </p>
              </div>
            </HoloCard3D>

            <HoloCard3D className="overflow-hidden flex flex-col">
              <div className="aspect-[4/3] w-full overflow-hidden bg-[#EEF4FD] relative">
                {!railImgFailed ? (
                  <img
                    src="/src/assets/images/high_speed_rail_corridor_1795811017325.jpg"
                    alt="High-speed electric passenger train passing illuminated rail signals at dusk"
                    referrerPolicy="no-referrer"
                    onError={() => setRailImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <TrainFront className="w-10 h-10 text-[#0A8FAA]" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#F7FAFF]/85 via-transparent to-transparent pointer-events-none" />
              </div>
              <div className="p-5 space-y-2 flex-1">
                <div className="flex items-center gap-2 text-xs text-[#0A8FAA] font-medium">
                  <TrainFront className="w-3.5 h-3.5" />
                  <span>Corridor Traction & Wayside Diagnostics</span>
                </div>
                <h3 className="text-lg font-semibold text-slate-50">
                  Overhead Catenary Voltage & Bearing Diagnostics
                </h3>
                <p className="text-sm font-light text-slate-300 leading-relaxed">
                  Detect substation breaker trips, catenary ice accretion, and hot axle bearings along electrified rail links to coordinate cross-platform transfers and bus bridges.
                </p>
              </div>
            </HoloCard3D>
          </div>
        </section>

        {/* Autonomous Operations Capabilities */}
        <section
          id="capabilities"
          className="max-w-[1200px] mx-auto px-6 py-12 border-t border-[#B9C9E2]/45"
        >
          <HoloCard3D intensity="subtle" className="p-6 lg:p-8">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-2 max-w-3xl">
                <div className="flex items-center gap-2 text-xs text-[#0A8FAA] font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>End-to-End Autonomous Disruption Desk</span>
                </div>
                <h2 className="text-xl font-semibold text-slate-50">
                  Coordinated Multi-Agent Pipeline & Station Desks
                </h2>
                <p className="text-sm font-light text-slate-300 leading-relaxed">
                  Alongside core disruption detection, impact mapping, ranked recovery plans, and single-send traveler alerts with outbound recovery calls, the console includes a multilingual kiosk & phone voice rebooking desk, live camera crowd density rerouting, and automated maintenance work-order dispatch with repair-window estimates.
                </p>
              </div>
            </div>
          </HoloCard3D>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#B9C9E2]/45 bg-[#F7FAFF]/95">
        <div className="max-w-[1200px] mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-3">
            <BackOnTrackLogo size="sm" />
            <HexawareBrandMark tone="white" compact />
          </div>
          <span>{APP_NAME} · {APP_TAGLINE}</span>
          <a href="#top" className="text-[#0A8FAA] hover:text-slate-50 transition-colors font-medium">
            Back to Top
          </a>
        </div>
      </footer>
    </div>
  );
};
