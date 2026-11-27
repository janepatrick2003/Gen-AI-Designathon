import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import type { FeedEvent, RecoveryOption } from '../types/operations';

interface RecoveryOptionsViewProps {
  event: FeedEvent;
  selectedOptionId: string | null;
  onSelectOption: (optionId: string) => void;
  onProceedToApproval: () => void;
}

export const RecoveryOptionsView: React.FC<RecoveryOptionsViewProps> = ({
  event,
  selectedOptionId,
  onSelectOption,
  onProceedToApproval,
}) => {
  const [isRecomputing, setIsRecomputing] = useState(false);

  const handleRecompute = () => {
    setIsRecomputing(true);
    window.setTimeout(() => {
      setIsRecomputing(false);
    }, 350);
  };

  const selectedOption = event.recoveryOptions.find(
    (opt) => opt.id === selectedOptionId
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            03. Recovery Options & Trade-Off Evaluation
          </h1>
          <p className="mt-1 text-sm text-slate-400 max-w-2xl">
            Compare candidate recovery plans synthesized for{' '}
            <span className="font-mono text-sky-300">{event.id}</span>. Evaluate confidence scores, delay exposure, crew legality, and net operating cost before controller sign-off.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRecompute}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium gloss-secondary rounded-md text-slate-200 transition-all whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRecomputing ? 'animate-spin' : ''}`} />
            <span>Re-Evaluate Scenarios</span>
          </button>

          <button
            type="button"
            disabled={!selectedOption}
            onClick={onProceedToApproval}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium gloss-primary text-white rounded-md disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap"
          >
            <span>Review & Approve Plan</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Trade-Off Comparison Table */}
      <div className="glass-panel rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-white/10 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">
            Side-by-Side Trade-Off Matrix ({event.recoveryOptions.length} Plans)
          </h2>
          <span className="text-xs text-slate-400">
            Select a plan row or card below to advance
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 bg-black/25 text-xs font-medium text-slate-400">
                <th className="py-2.5 px-4 whitespace-nowrap">Plan</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Strategy</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Confidence</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Est. Net Cost</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Avg Delay</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Conn. Saved</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Crew Legal</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Cascade Risk</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] text-sm">
              {event.recoveryOptions.map((opt) => {
                const isSelected = opt.id === selectedOptionId;
                return (
                  <tr
                    key={opt.id}
                    onClick={() => onSelectOption(opt.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-500/15' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-semibold text-xs text-white">
                        {opt.label}
                      </span>
                      {opt.recommended && (
                        <span className="ml-2 text-xs font-medium text-sky-300">
                          Recommended
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-300 whitespace-nowrap">
                      {opt.strategyType}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs font-semibold text-white tabular-nums whitespace-nowrap">
                      {opt.confidence.overall}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-100 tabular-nums whitespace-nowrap">
                      ${opt.tradeOffs.netCostUsd.toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-100 tabular-nums whitespace-nowrap">
                      +{opt.tradeOffs.avgDelayMin} min
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-emerald-400 font-medium tabular-nums whitespace-nowrap">
                      {opt.tradeOffs.connectionsPreservedPct}%
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-100 tabular-nums whitespace-nowrap">
                      {opt.tradeOffs.crewCompliancePct}%
                    </td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          opt.tradeOffs.cascadeRisk === 'Low'
                            ? 'text-emerald-400'
                            : opt.tradeOffs.cascadeRisk === 'Moderate'
                            ? 'text-amber-400'
                            : 'text-rose-400'
                        }
                      >
                        {opt.tradeOffs.cascadeRisk}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed Option Cards */}
      {isRecomputing ? (
        <div className="grid grid-cols-1 gap-4">
          {[1, 2].map((skeleton) => (
            <div
              key={skeleton}
              className="h-56 glass-panel rounded-xl p-6 animate-pulse"
            >
              <div className="h-4 w-40 bg-white/10 rounded" />
              <div className="mt-3 h-6 w-2/3 bg-white/10 rounded" />
              <div className="mt-4 h-3 w-full bg-white/[0.06] rounded" />
              <div className="mt-2 h-3 w-5/6 bg-white/[0.06] rounded" />
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {event.recoveryOptions.map((option) => (
            <RecoveryOptionCard
              key={option.id}
              option={option}
              isSelected={option.id === selectedOptionId}
              onSelect={() => onSelectOption(option.id)}
              onApproveNow={() => {
                onSelectOption(option.id);
                onProceedToApproval();
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface RecoveryOptionCardProps {
  option: RecoveryOption;
  isSelected: boolean;
  onSelect: () => void;
  onApproveNow: () => void;
}

const RecoveryOptionCard: React.FC<RecoveryOptionCardProps> = ({
  option,
  isSelected,
  onSelect,
  onApproveNow,
}) => {
  return (
    <div
      className={`glass-panel rounded-xl transition-all p-6 ${
        isSelected
          ? 'ring-1 ring-sky-400/70 border-sky-400/50'
          : 'hover:border-white/20'
      }`}
    >
      {/* Top Row: Title + Confidence + Select Action */}
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-white">{option.label}</span>
            <span aria-hidden="true">·</span>
            <span>{option.strategyType}</span>
            {option.recommended && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-sky-300">
                  Highest Confidence Fit
                </span>
              </>
            )}
          </div>
          <h3 className="text-lg font-semibold text-white leading-snug">
            {option.title}
          </h3>
          <p className="text-sm text-slate-300 max-w-3xl leading-relaxed">
            {option.summary}
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right">
            <div className="text-xs text-slate-400">Confidence Score</div>
            <div className="text-2xl font-mono font-semibold text-sky-300 tabular-nums">
              {option.confidence.overall}%
            </div>
          </div>

          <button
            type="button"
            onClick={onSelect}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
              isSelected
                ? 'gloss-primary text-white'
                : 'gloss-secondary text-slate-200'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Selected</span>
              </>
            ) : (
              <span>Select Plan</span>
            )}
          </button>
        </div>
      </div>

      {/* Confidence Factors & Quantitative Trade-Offs */}
      <div className="mt-5 pt-5 border-t border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Confidence Breakdown */}
        <div className="lg:col-span-4 space-y-3">
          <div className="text-xs font-semibold text-white">
            Confidence Breakdown
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            {option.confidence.rationale}
          </p>
          <div className="space-y-2 pt-1">
            <ScoreBar label="Historical Match" value={option.confidence.historicalMatch} />
            <ScoreBar label="Crew Margin" value={option.confidence.crewBuffer} />
            <ScoreBar label="Asset Readiness" value={option.confidence.assetReadiness} />
          </div>
        </div>

        {/* Pros & Cons Trade-Offs */}
        <div className="lg:col-span-4 space-y-3">
          <div className="text-xs font-semibold text-white">
            Operational Trade-Offs
          </div>
          <div>
            <div className="text-[11px] font-medium text-emerald-400 mb-1">
              Benefits
            </div>
            <ul className="space-y-1 text-xs text-slate-300">
              {option.pros.map((pro, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-emerald-400 font-semibold">+</span>
                  <span>{pro}</span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-[11px] font-medium text-amber-400 mb-1">
              Constraints & Risks
            </div>
            <ul className="space-y-1 text-xs text-slate-300">
              {option.cons.map((con, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="text-amber-400 font-semibold">-</span>
                  <span>{con}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Execution Steps */}
        <div className="lg:col-span-4 space-y-3">
          <div className="text-xs font-semibold text-white">
            Dispatch Execution Steps
          </div>
          <ol className="space-y-1.5 text-xs text-slate-300">
            {option.executionSteps.map((step, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="font-mono text-slate-500 tabular-nums">
                  {String(idx + 1).padStart(2, '0')}.
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          {isSelected && (
            <div className="pt-2">
              <button
                type="button"
                onClick={onApproveNow}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium gloss-primary text-white rounded-md transition-all"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Proceed to Controller Approval</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const ScoreBar: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono font-medium text-slate-100 tabular-nums">{value}%</span>
    </div>
    <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
      <div
        className="h-full bg-gradient-to-r from-sky-400 to-blue-500 rounded-full"
        style={{ width: `${value}%` }}
      />
    </div>
  </div>
);
