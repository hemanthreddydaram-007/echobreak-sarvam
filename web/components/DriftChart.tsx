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
      <div className="flex h-36 items-center justify-center rounded-xl border-2 border-dashed border-[#0F0F12]/40 bg-[#F0ECE1] px-4 text-center font-mono text-xs font-semibold text-[#52525B]">
        Run a drift loop to plot WER &amp; CER across rounds.
      </div>
    );
  }

  const width = 460;
  const height = 172;
  const padL = 42;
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
                stroke="#0F0F1222"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-[#52525B] font-mono text-[10px] font-bold"
              >
                {val}
              </text>
            </g>
          );
        })}

        {basePoints && (
          <polyline
            fill="none"
            stroke="#059669"
            strokeWidth="2.5"
            strokeDasharray="6 3"
            points={basePoints}
          />
        )}
        <polyline fill="none" stroke="#0F0F12" strokeWidth="2.5" points={werPoints} />
        <polyline
          fill="none"
          stroke="#71717A"
          strokeWidth="2"
          strokeDasharray="5 3"
          points={cerPoints}
        />

        {baselineRounds?.map((r, i) => (
          <circle
            key={`b-${r.round}`}
            cx={xFor(i)}
            cy={yFor(r.wer)}
            r="4.5"
            fill="#059669"
            stroke="#0F0F12"
            strokeWidth="2"
          />
        ))}

        {rounds.map((r, i) => (
          <g key={r.round}>
            <circle
              cx={xFor(i)}
              cy={yFor(r.wer)}
              r="5"
              fill="#CCFF00"
              stroke="#0F0F12"
              strokeWidth="2"
            />
            <circle
              cx={xFor(i)}
              cy={yFor(r.cer)}
              r="4"
              fill="#FFFFFF"
              stroke="#71717A"
              strokeWidth="2"
            />
            <text
              x={xFor(i)}
              y={height - 6}
              textAnchor="middle"
              className="fill-[#0F0F12] font-mono text-[11px] font-extrabold"
            >
              R{r.round}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-3 flex flex-wrap gap-3 text-[11px] font-bold text-[#0F0F12]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full border-2 border-[#0F0F12] bg-[#CCFF00]" />
          {candidateLabel}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full border-2 border-[#71717A] bg-[#FFFFFF]" />
          CER
        </span>
        {baselineRounds && baselineRounds.length > 0 && (
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full border-2 border-[#0F0F12] bg-[#059669]" />
            {baselineLabel}
          </span>
        )}
      </div>
    </div>
  );
}
