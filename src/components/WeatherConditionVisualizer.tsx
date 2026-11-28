import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CloudFog,
  CloudLightning,
  Flame,
  Snowflake,
  Sun,
  Wind,
  Zap,
} from 'lucide-react';
import type { FeedSourceType, WeatherTelemetryParams } from '../types/operations';
import { HoloCard3D } from './HoloCard3D';

interface WeatherConditionVisualizerProps {
  simMode: FeedSourceType;
  params: WeatherTelemetryParams;
}

export const WeatherConditionVisualizer: React.FC<WeatherConditionVisualizerProps> = ({
  simMode,
  params,
}) => {
  const windNorm = Math.min(1, Math.max(0, (params.crosswindKt - 10) / 60));
  const fogNorm = Math.min(1, Math.max(0, (3500 - params.rvrFt) / 3100));
  const iceNorm = Math.min(1, Math.max(0, params.icingMm / 14));

  const voltageFault = params.catenaryVoltageKv < 21;
  const hydraulicFault = params.hydraulicPsi < 2800;
  const bearingFault = params.bearingTempC > 85;

  let conditionKey = 'nominal';
  let conditionTitle = 'Clear Corridor Operations';
  let conditionDetail = `${params.hubCode} visibility and wind limits nominal`;
  let tintClass = 'from-[#EEF4FD]/85 via-[#F7FAFF]/85 to-emerald-950/35';
  let IconComponent = Sun;
  let iconColor = 'text-emerald-400';

  if (simMode === 'weather') {
    if (params.crosswindKt > 45 || params.windShearKt > 22) {
      conditionKey = 'microburst';
      conditionTitle = 'Severe Crosswind & Wind Shear';
      conditionDetail = `${params.crosswindKt} kt gusts · -${params.windShearKt} kt shear loss`;
      tintClass = 'from-[#FDECEC]/85 via-[#EEF4FD]/85 to-[#FFF4DC]/55';
      IconComponent = CloudLightning;
      iconColor = 'text-[#DA2D2C]';
    } else if (params.icingMm > 4 || (params.temperatureC <= 0 && params.icingMm > 2)) {
      conditionKey = 'icing';
      conditionTitle = 'Freezing Icing & Catenary Frost';
      conditionDetail = `${params.icingMm.toFixed(1)} mm accretion at ${params.temperatureC} °C`;
      tintClass = 'from-[#EEF4FD]/90 via-[#F7FAFF]/85 to-[#3C2CDA]/45';
      IconComponent = Snowflake;
      iconColor = 'text-[#0A8FAA]';
    } else if (params.rvrFt < 2400) {
      conditionKey = 'fog';
      conditionTitle = 'Low-Visibility RVR Fog Bank';
      conditionDetail = `${params.rvrFt.toLocaleString()} ft visual range`;
      tintClass = 'from-[#E2ECF9]/85 via-[#EEF4FD]/90 to-[#FFF4DC]/45';
      IconComponent = CloudFog;
      iconColor = 'text-[#A86A00]';
    } else if (params.crosswindKt > 35 || params.windShearKt > 15) {
      conditionKey = 'gusts';
      conditionTitle = 'Elevated Crosswind Advisory';
      conditionDetail = `${params.crosswindKt} kt boundary gusts at ${params.hubCode}`;
      tintClass = 'from-[#FFF4DC]/70 via-[#EEF4FD]/85 to-[#F7FAFF]/85';
      IconComponent = Wind;
      iconColor = 'text-[#B86E00]';
    }
  } else {
    if (voltageFault) {
      conditionKey = 'voltage';
      conditionTitle = 'Catenary Traction Voltage Drop';
      conditionDetail = `${params.catenaryVoltageKv.toFixed(1)} kV (21.0 kV minimum)`;
      tintClass = 'from-[#FDECEC]/80 via-[#EEF4FD]/85 to-[#3C2CDA]/45';
      IconComponent = Zap;
      iconColor = 'text-[#B86E00]';
    } else if (bearingFault) {
      conditionKey = 'bearing';
      conditionTitle = 'Wayside Hot Axle Bearing Alert';
      conditionDetail = `${params.bearingTempC} °C thermal spike detected`;
      tintClass = 'from-[#FDECEC]/85 via-[#EEF4FD]/85 to-[#FFF4DC]/55';
      IconComponent = Flame;
      iconColor = 'text-[#DA2D2C]';
    } else if (hydraulicFault) {
      conditionKey = 'hydraulic';
      conditionTitle = 'Aircraft Hydraulic Pressure Decay';
      conditionDetail = `${params.hydraulicPsi.toLocaleString()} psi (2,800 psi min)`;
      tintClass = 'from-[#FFF4DC]/75 via-[#EEF4FD]/85 to-[#F7FAFF]/85';
      IconComponent = Zap;
      iconColor = 'text-[#A86A00]';
    } else {
      conditionKey = 'asset_nominal';
      conditionTitle = 'Traction & Fleet Systems Nominal';
      conditionDetail = `${params.catenaryVoltageKv.toFixed(1)} kV · ${params.hydraulicPsi.toLocaleString()} psi`;
      tintClass = 'from-[#EEF4FD]/85 via-[#F7FAFF]/85 to-emerald-950/35';
      IconComponent = Zap;
      iconColor = 'text-emerald-400';
    }
  }

  const windDuration = Math.max(0.45, 2.2 - windNorm * 1.6);

  return (
    <HoloCard3D
      intensity="normal"
      className={`overflow-hidden bg-gradient-to-br ${tintClass} p-5 transition-colors duration-300`}
    >
      {/* Animated Fog Veil (scales smoothly with RVR visibility) */}
      {simMode === 'weather' && (
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-r from-[#CBD0E5]/20 via-[#EEEFF2]/25 to-[#F8F8F9]/15 backdrop-blur-[2px] rounded-xl"
          animate={{ opacity: fogNorm * 0.65 }}
          transition={{ duration: 0.25 }}
        />
      )}

      {/* Animated Frost Rim (scales with icing mm) */}
      {simMode === 'weather' && (
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none rounded-xl border-2 border-[#14CBDE]/60"
          animate={{ opacity: iceNorm * 0.85 }}
          transition={{ duration: 0.25 }}
        />
      )}

      {/* Animated Wind Streak Lines (speed scales with crosswindKt) */}
      {simMode === 'weather' && (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none overflow-hidden opacity-50 rounded-xl"
        >
          {[18, 38, 62, 82].map((topPct, idx) => (
            <motion.div
              key={topPct}
              className="absolute h-[1.5px] rounded-full bg-gradient-to-r from-transparent via-[#14CBDE] to-transparent"
              style={{ top: `${topPct}%`, width: `${90 + idx * 25}px` }}
              animate={{ x: ['-140px', '560px'], opacity: [0, 0.2 + windNorm * 0.8, 0] }}
              transition={{
                duration: windDuration + idx * 0.12,
                repeat: Infinity,
                ease: 'linear',
              }}
            />
          ))}
        </div>
      )}

      {/* Animated Asset Electrical / Thermal Pulse */}
      {simMode === 'asset_health' && (
        <motion.div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-r from-transparent via-amber-400/10 to-transparent rounded-xl"
          animate={{
            opacity: voltageFault || bearingFault || hydraulicFault ? [0.15, 0.55, 0.15] : 0,
          }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
        />
      )}

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <AnimatePresence mode="wait">
          <motion.div
            key={conditionKey}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="flex items-center gap-3.5"
          >
            <div className="tile-3d h-12 w-12 rounded-lg flex items-center justify-center shrink-0">
              <IconComponent className={`w-5 h-5 ${iconColor}`} />
            </div>
            <div>
              <div className="text-xs font-mono text-slate-300">
                {params.hubCode} Live Condition Preview
              </div>
              <div className="text-base font-semibold text-slate-50">
                {conditionTitle}
              </div>
              <div className="text-xs text-slate-300 mt-0.5">{conditionDetail}</div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Live 3D Telemetry Micro-Readout Tiles */}
        <div className="grid grid-cols-3 gap-3 text-xs shrink-0">
          {simMode === 'weather' ? (
            <>
              <div className="tile-3d rounded-lg px-3 py-2">
                <div className="text-slate-400">Wind</div>
                <div className="font-mono font-semibold text-slate-50 tabular-nums">
                  {params.crosswindKt} kt
                </div>
              </div>
              <div className="tile-3d rounded-lg px-3 py-2">
                <div className="text-slate-400">RVR</div>
                <div className="font-mono font-semibold text-slate-50 tabular-nums">
                  {params.rvrFt.toLocaleString()} ft
                </div>
              </div>
              <div className="tile-3d rounded-lg px-3 py-2">
                <div className="text-slate-400">Ice / Temp</div>
                <div className="font-mono font-semibold text-slate-50 tabular-nums">
                  {params.icingMm.toFixed(1)}mm / {params.temperatureC}°C
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="tile-3d rounded-lg px-3 py-2">
                <div className="text-slate-400">Catenary</div>
                <div className="font-mono font-semibold text-slate-50 tabular-nums">
                  {params.catenaryVoltageKv.toFixed(1)} kV
                </div>
              </div>
              <div className="tile-3d rounded-lg px-3 py-2">
                <div className="text-slate-400">Hydraulic</div>
                <div className="font-mono font-semibold text-slate-50 tabular-nums">
                  {params.hydraulicPsi.toLocaleString()} psi
                </div>
              </div>
              <div className="tile-3d rounded-lg px-3 py-2">
                <div className="text-slate-400">Bearing</div>
                <div className="font-mono font-semibold text-slate-50 tabular-nums">
                  {params.bearingTempC} °C
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </HoloCard3D>
  );
};
