import React, { useMemo } from "react";
import { Box, Chip, Paper, Stack, Typography } from "@mui/material";
import { getNumber } from "../../utils/calcs";
import { getColorByThreshold, getRenderableThresholdColor } from "../../utils/colorUtils";

const HISTOGRAM_WIDTH = 1120;
const HISTOGRAM_HEIGHT = 430;
const PADDING = { left: 64, right: 30, top: 44, bottom: 58 };

const formatDamage = (value) => Number(value || 0).toFixed(2);
const formatPercent = (value) => `${Number(value || 0).toFixed(1)}%`;

const buildChartRows = (data) =>
  Object.entries(data)
    .map(([name, row]) => {
      const rawValue = row?.["Average Damage"];
      if (rawValue === undefined || rawValue === null || rawValue === "") return null;
      return {
        name,
        averageDamage: getNumber(rawValue),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.averageDamage - b.averageDamage || a.name.localeCompare(b.name));

const buildThresholdBands = (min, max, count = 8) => {
  const span = max - min;
  return Array.from({ length: count }, (_, index) => {
    const start = min + (span * index) / count;
    const end = min + (span * (index + 1)) / count;
    return {
      label: `T${index + 1}`,
      start,
      end,
      midpoint: (start + end) / 2,
    };
  });
};

const buildPercentBins = (max) => {
  if (max === 0) {
    return [
      { label: "0-30%", minPercent: 0, maxPercent: 30, players: [] },
      ...Array.from({ length: 7 }, (_, index) => {
        const start = 30 + index * 10;
        return {
          label: `${start}-${start + 10}%`,
          minPercent: start,
          maxPercent: start + 10,
          players: [],
        };
      }),
    ];
  }

  return Array.from({ length: 10 }, (_, index) => ({
    label: `${index * 10}-${index === 9 ? 100 : (index + 1) * 10}%`,
    minPercent: index * 10,
    maxPercent: index === 9 ? 100 : (index + 1) * 10,
    players: [],
  }));
};

const getShortName = (name) => (name.length > 13 ? `${name.slice(0, 12)}...` : name);

export default function DamageCharts({ data = {}, thresholds = [] }) {
  const chart = useMemo(() => {
    const rows = buildChartRows(data);
    const values = rows.map((row) => row.averageDamage);
    const min = values.length ? Math.min(...values) : 0;
    const max = values.length ? Math.max(...values) : 0;
    const bands = buildThresholdBands(min, max);
    const bins = buildPercentBins(max);

    rows.forEach((row) => {
      const percentOfMax = max > 0 ? (row.averageDamage / max) * 100 : 0;
      const binIndex = bins.findIndex((bin, index) =>
        percentOfMax >= bin.minPercent &&
        (percentOfMax < bin.maxPercent || index === bins.length - 1)
      );
      const safeBinIndex = binIndex === -1 ? 0 : binIndex;
      bins[safeBinIndex].players.push({
        ...row,
        percentOfMax,
      });
    });

    const maxCount = Math.max(1, ...bins.map((bin) => bin.players.length));
    const plotWidth = HISTOGRAM_WIDTH - PADDING.left - PADDING.right;
    const plotHeight = HISTOGRAM_HEIGHT - PADDING.top - PADDING.bottom;
    const barSlot = plotWidth / bins.length;
    const barWidth = barSlot * 0.62;
    const baseline = HISTOGRAM_HEIGHT - PADDING.bottom;

    const plottedBins = bins.map((bin, index) => {
      const x = PADDING.left + index * barSlot + (barSlot - barWidth) / 2;
      const height = (bin.players.length / maxCount) * plotHeight;
      const y = baseline - height;
      const dotGap = height > 28 ? height / (bin.players.length + 1) : 18;
      // Names overlap once dots are closer than one text line; fall back to hover tooltips.
      const showLabels = dotGap >= 12 && bin.players.length <= 12;
      const dots = bin.players.map((player, playerIndex) => {
        const dotX = x + Math.max(8, barWidth * 0.16);
        const dotY = Math.max(PADDING.top + 6, Math.min(baseline - 16, baseline - dotGap * (playerIndex + 1)));
        return {
          ...player,
          x: dotX,
          y: dotY,
          color: getRenderableThresholdColor(getColorByThreshold(player.averageDamage, thresholds)),
        };
      });
      return {
        ...bin,
        x,
        y,
        height,
        barWidth,
        dots,
        showLabels,
      };
    });

    const yTicks = Array.from({ length: Math.min(maxCount, 5) + 1 }, (_, index) =>
      Math.round((maxCount / Math.min(maxCount, 5)) * index)
    ).filter((tick, index, list) => list.indexOf(tick) === index);

    return {
      rows,
      bins: plottedBins,
      bands,
      min,
      max,
      maxCount,
      yTicks,
    };
  }, [data, thresholds]);

  if (!chart.rows.length) return null;

  const minPlayer = chart.rows[0];
  const maxPlayer = chart.rows[chart.rows.length - 1];
  const histogramBaseline = HISTOGRAM_HEIGHT - PADDING.bottom;
  const histogramPlotHeight = HISTOGRAM_HEIGHT - PADDING.top - PADDING.bottom;

  return (
    <Stack spacing={2.5} sx={{ mb: 4 }}>
      <Paper
        elevation={0}
        sx={{
          width: "100%",
          p: { xs: 1.75, md: 2.5 },
          border: "1px solid rgba(15,23,42,0.08)",
          borderRadius: 2,
          background: "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",
          boxShadow: "none",
        }}
      >
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1.5} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 900 }}>
              Average Damage Distribution
            </Typography>
            <Typography variant="body2" color="text.secondary">
              X-axis is percent of max Average Damage. Y-axis is number of players in each band. Hover a marker to see the player.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Chip size="small" label={`Min ${minPlayer.name}: ${formatDamage(minPlayer.averageDamage)}`} />
            <Chip size="small" color="primary" label={`Max ${maxPlayer.name}: ${formatDamage(maxPlayer.averageDamage)}`} />
          </Stack>
        </Stack>

        <Box sx={{ width: "100%", overflowX: "auto" }}>
          <Box
            component="svg"
            viewBox={`0 0 ${HISTOGRAM_WIDTH} ${HISTOGRAM_HEIGHT}`}
            role="img"
            aria-label="Average damage percentage distribution bar chart"
            sx={{ display: "block", width: "100%", minWidth: 640, height: "auto" }}
          >
            <rect x="0" y="0" width={HISTOGRAM_WIDTH} height={HISTOGRAM_HEIGHT} rx="10" fill="#f8fafc" />
            {chart.yTicks.map((tick) => {
              const y = histogramBaseline - (tick / chart.maxCount) * histogramPlotHeight;
              return (
                <g key={tick}>
                  <line x1={PADDING.left} y1={y} x2={HISTOGRAM_WIDTH - PADDING.right} y2={y} stroke="#dbe3ef" strokeDasharray="4 5" />
                  <text x={PADDING.left - 14} y={y + 4} textAnchor="end" fontSize="12" fill="#64748b">
                    {tick}
                  </text>
                </g>
              );
            })}
            <line x1={PADDING.left} y1={histogramBaseline} x2={HISTOGRAM_WIDTH - PADDING.right} y2={histogramBaseline} stroke="#94a3b8" strokeWidth="1.5" />
            <line x1={PADDING.left} y1={PADDING.top} x2={PADDING.left} y2={histogramBaseline} stroke="#94a3b8" strokeWidth="1.5" />
            <text x={18} y={HISTOGRAM_HEIGHT / 2} textAnchor="middle" fontSize="12" fontWeight="700" fill="#334155" transform={`rotate(-90 18 ${HISTOGRAM_HEIGHT / 2})`}>
              Number of players
            </text>
            <text x={HISTOGRAM_WIDTH / 2} y={HISTOGRAM_HEIGHT - 12} textAnchor="middle" fontSize="12" fontWeight="700" fill="#334155">
              Average Damage as percent of current maximum
            </text>

            {chart.bins.map((bin) => (
              <g key={bin.label}>
                <rect
                  x={bin.x}
                  y={bin.y}
                  width={bin.barWidth}
                  height={Math.max(2, bin.height)}
                  rx="6"
                  fill={bin.players.length ? "#93c5fd" : "#e2e8f0"}
                  opacity={bin.players.length ? 0.78 : 0.8}
                >
                  <title>{`${bin.label}: ${bin.players.length} player${bin.players.length === 1 ? "" : "s"}`}</title>
                </rect>
                <text x={bin.x + bin.barWidth * 0.72} y={Math.max(PADDING.top - 8, bin.y - 10)} textAnchor="middle" fontSize="12" fontWeight="800" fill="#0f172a">
                  {bin.players.length}
                </text>
                <text x={bin.x + bin.barWidth / 2} y={HISTOGRAM_HEIGHT - 34} textAnchor="middle" fontSize="11" fill="#64748b">
                  {bin.label}
                </text>
                {bin.dots.map((dot) => (
                  <g key={`${bin.label}-${dot.name}`} opacity="0.78">
                    <title>{`${dot.name}: ${formatDamage(dot.averageDamage)} avg, ${formatPercent(dot.percentOfMax)} of max`}</title>
                    <rect
                      x={dot.x - 4.5}
                      y={dot.y - 4.5}
                      width="9"
                      height="9"
                      rx="2"
                      fill={dot.color}
                      stroke="#ffffff"
                      strokeWidth="1"
                    />
                    {bin.showLabels && (
                      <text x={dot.x + 8} y={dot.y + 3.5} fontSize="9" fill="#334155">
                        {getShortName(dot.name)}
                      </text>
                    )}
                  </g>
                ))}
              </g>
            ))}
          </Box>
        </Box>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          width: "100%",
          p: { xs: 1.75, md: 2.5 },
          border: "1px solid rgba(15,23,42,0.08)",
          borderRadius: 2,
          backgroundColor: "#ffffff",
          boxShadow: "none",
        }}
      >
        <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1.5} sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 900 }}>
              8-Part Threshold Guide
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Equal Average Damage bands from current minimum to current maximum.
            </Typography>
          </Box>
          <Chip size="small" label={`${formatDamage(chart.min)} - ${formatDamage(chart.max)}`} />
        </Stack>

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))", lg: "repeat(8, minmax(0, 1fr))" },
            gap: 1,
          }}
        >
          {chart.bands.map((band, index) => {
            const strength = index / Math.max(1, chart.bands.length - 1);
            return (
              <Box
                key={band.label}
                title={`${band.label}: ${formatDamage(band.start)} to ${formatDamage(band.end)}. Mid ${formatDamage(band.midpoint)}`}
                sx={{
                  p: 1.25,
                  borderRadius: 2,
                  border: "1px solid rgba(29,78,216,0.16)",
                  backgroundColor: `rgba(29, 78, 216, ${0.05 + strength * 0.2})`,
                  textAlign: "center",
                }}
              >
                <Typography variant="subtitle2" sx={{ fontWeight: 900, color: "primary.dark" }}>{band.label}</Typography>
                <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{formatDamage(band.start)}</Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>to {formatDamage(band.end)}</Typography>
              </Box>
            );
          })}
        </Box>
      </Paper>
    </Stack>
  );
}
