"use client";

import type { RoundResult } from "@/lib/api";

export function DriftChart({
  rounds,
  baselineRounds,
  candidateLabel = "WER",
  baselineLabel = "Baseline WER",
}: {
  rounds: RoundResult[];
  baselineRounds?: RoundResult[];
  candidateLabel?: string;
  baselineLabel?: string;
}) {
  if (!rounds.length) {
    return (
      <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-700 text-xs text-slate-400">
        Run a drift loop to plot WER &amp; CER across rounds.
      </div>
    );
  }

  const width = 420;
  const height = 165;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const allVals = [
    ...rounds.flatMap((r) => [r.wer, r.cer]),
    ...(baselineRounds ? baselineRounds.map((r) => r.wer) : []),
  ];
  const maxVal = Math.max(0.6, ...allVals);
  const count = Math.max(rounds.length, baselineRounds?.length || 0);

  const xFor = (i: number) =>
    count <= 1
      ? (padL + width - padR) / 2
      : padL + (i / (count - 1)) * (width - padL - padR);

  const yFor = (v: number) =>
    padT + (1 - Math.min(v, maxVal) / maxVal) * (height - padT - padB);

  const werPoints = rounds.map((r, i) => `${xFor(i)},${yFor(r.wer)}`).join(" ");
  const cerPoints = rounds.map((r, i) => `${xFor(i)},${yFor(r.cer)}`).join(" ");
  const basePoints = baselineRounds
    ? baselineRounds.map((r, i) => `${xFor(i)},${yFor(r.wer)}`).join(" ")
    : "";

  return (
    <div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label="WER and CER drift across rounds"
      >
        {[0, 0.5, 1].map((t) => {
          const val = (maxVal * t).toFixed(2);
          const y = yFor(Number(val));
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#1e293b"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[10px]"
              >
                {val}
              </text>
            </g>
          );
        })}

        {basePoints && (
          <polyline
            fill="none"
            stroke="#a78bfa"
            strokeWidth="2"
            strokeDasharray="6 3"
            points={basePoints}
          />
        )}
        <polyline fill="none" stroke="#f97316" strokeWidth="2.5" points={werPoints} />
        <polyline
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeDasharray="4 3"
          points={cerPoints}
        />

        {baselineRounds?.map((r, i) => (
          <circle key={`b-${r.round}`} cx={xFor(i)} cy={yFor(r.wer)} r="3.5" fill="#a78bfa" />
        ))}

        {rounds.map((r, i) => (
          <g key={r.round}>
            <circle cx={xFor(i)} cy={yFor(r.wer)} r="4" fill="#f97316" />
            <circle cx={xFor(i)} cy={yFor(r.cer)} r="3.5" fill="#38bdf8" />
            <text
              x={xFor(i)}
              y={height - 8}
              textAnchor="middle"
              className="fill-slate-300 text-[11px]"
            >
              R{r.round}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-2 flex flex-wrap gap-4 text-xs text-slate-300">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-orange-500" />
          {candidateLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-sky-400" />
          CER
        </span>
        {baselineRounds && baselineRounds.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-violet-400" />
            {baselineLabel}
          </span>
        )}
      </div>
    </div>
  );
}
