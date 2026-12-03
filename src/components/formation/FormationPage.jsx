import React, { useContext, useState, useEffect } from "react";
import {
  Alert, Box, Typography, Stack, Paper, Accordion, Snackbar,
  AccordionSummary, AccordionDetails, Divider, IconButton, Tooltip, Skeleton
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import FormationForm from "./FormationForm";
import FormationTable from "./FormationTable";
import PageHeader from "../PageHeader";
import { AuthContext } from "../../utils/authContext";

import { db } from "../../utils/firebase";
import { collection, getDocs, doc, getDoc } from "firebase/firestore";
import { getRenderableThresholdColor, normalizeThresholds } from "../../utils/colorUtils";
import { getThresholdGroupLabel } from "../../utils/thresholdLabels";

export default function FormationPage() {
  const { isAdmin } = useContext(AuthContext);

  const [groupedData, setGroupedData] = useState({});
  const [groupedCavalryData, setGroupedCavalryData] = useState({});
  const [groupedSiegeData, setGroupedSiegeData] = useState({});
  const [groupedAverageData, setGroupedAverageData] = useState({});
  const [thresholds, setThresholds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [noThresholds, setNoThresholds] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [copyStatus, setCopyStatus] = useState(null);

  const [form1, setForm1] = useState({ total: "", guards: "", damage_troops: "", at10: "", at9: "", at8: "", at7: "", ct10: "", ct9: "", ct8: "", ct7: "", st10: "", st9: "", st8: "", st7: "" });
  const [form2, setForm2] = useState({ total: "", guards: "", damage_troops: "", at10: "", at9: "", at8: "", at7: "", ct10: "", ct9: "", ct8: "", ct7: "", st10: "", st9: "", st8: "", st7: "" });
  const [towerFormationRefresh, setTowerFormationRefresh] = useState(0);
  const [throneFormationRefresh, setThroneFormationRefresh] = useState(0);

  useEffect(() => {
    const fetchThresholdsAndData = async () => {
      setLoading(true);
      setLoadError("");
      try {
        const thresholdsRef = doc(db, "settings", "thresholds");
        const thresholdsSnap = await getDoc(thresholdsRef);
        if (!thresholdsSnap.exists()) {
          setNoThresholds(true);
          return;
        }

        const tData = normalizeThresholds(thresholdsSnap.data().thresholds);
        setThresholds(tData);
        setNoThresholds(tData.length === 0);

        const colorNames = {};
        tData.forEach(th => colorNames[th.color] = th.name);

        const playersSnap = await getDocs(collection(db, "stats"));

        const newGroupedData = {};
        const newGroupedCavalryData = {};
        const newGroupedSiegeData = {};
        const newGroupedAverageData = {};

        tData.forEach(t => {
          newGroupedData[t.color] = [{ colorName: t.name, avgDamage: 0 }];
          newGroupedCavalryData[t.color] = [{ colorName: t.name, avgDamage: 0 }];
          newGroupedSiegeData[t.color] = [{ colorName: t.name, avgDamage: 0 }];
          newGroupedAverageData[t.color] = [{ colorName: t.name, avgDamage: 0 }];
        });

        playersSnap.forEach(playerDoc => {
          const playerName = playerDoc.id;
          const data = playerDoc.data();
          const archerVal = parseFloat(data["Final Archer Damage"]) || 0;
          const cavalryVal = parseFloat(data["Final Cavalry Damage"]) || 0;
          const siegeVal = parseFloat(data["Final Siege Damage"]) || 0;
          const avgVal = parseFloat((data["Average Damage"])) || 0;

          const archerMatch = tData.slice().sort((a, b) => b.limit - a.limit).find(t => archerVal >= t.limit);
          const archerColor = archerMatch?.color || "default";
          if (!newGroupedData[archerColor]) newGroupedData[archerColor] = [{ colorName: colorNames[archerColor] || archerColor }];
          newGroupedData[archerColor].push({ name: playerName, damage: archerVal });

          const cavalryMatch = tData.slice().sort((a, b) => b.limit - a.limit).find(t => cavalryVal >= t.limit);
          const cavalryColor = cavalryMatch?.color || "default";
          if (!newGroupedCavalryData[cavalryColor]) newGroupedCavalryData[cavalryColor] = [{ colorName: colorNames[cavalryColor] || cavalryColor }];
          newGroupedCavalryData[cavalryColor].push({ name: playerName, damage: cavalryVal });

          const siegeMatch = tData.slice().sort((a, b) => b.limit - a.limit).find(t => siegeVal >= t.limit);
          const siegeColor = siegeMatch?.color || "default";
          if (!newGroupedSiegeData[siegeColor]) newGroupedSiegeData[siegeColor] = [{ colorName: colorNames[siegeColor] || siegeColor }];
          newGroupedSiegeData[siegeColor].push({ name: playerName, damage: siegeVal });

          const avgMatch = tData.slice().sort((a, b) => b.limit - a.limit).find(t => avgVal >= t.limit);
          const avgColor = avgMatch?.color || "default";
          if (!newGroupedAverageData[avgColor]) newGroupedAverageData[avgColor] = [{ colorName: colorNames[avgColor] || avgColor }];
          newGroupedAverageData[avgColor].push({ name: playerName, damage: avgVal });
        });

        const computeAverages = (group) => {
          for (const color in group) {
            const players = group[color].filter(p => typeof p === "object" && "damage" in p);
            if (players.length > 0) {
              const total = players.reduce((sum, p) => sum + (p.damage || 0), 0);
              const avg = total / players.length;
              group[color][0].avgDamage = parseFloat(avg.toFixed(2));
            }
          }
        };

        computeAverages(newGroupedData);
        computeAverages(newGroupedCavalryData);
        computeAverages(newGroupedSiegeData);
        computeAverages(newGroupedAverageData);

        setGroupedData(newGroupedData);
        setGroupedCavalryData(newGroupedCavalryData);
        setGroupedSiegeData(newGroupedSiegeData);
        setGroupedAverageData(newGroupedAverageData);
      } catch (error) {
        console.error("Error fetching data:", error);
        setLoadError("Damage groups could not be loaded. Reload the page to try again.");
      } finally {
        setLoading(false);
      }
    };

    fetchThresholdsAndData();
  }, []);

  const colorSortOrder = thresholds?.map(t => t.color) || [];
  const getSortedGroups = (data) => Object.keys(data).sort((a, b) => colorSortOrder.indexOf(b) - colorSortOrder.indexOf(a));

  // Named thresholds keep their name; unnamed ones show "Tier N" instead of a hex code.
  const getGroupTitle = (meta, color) => meta[0]?.colorName || getThresholdGroupLabel(color, thresholds);

  const handleCopy = (players, color) => {
    const groupName = getGroupTitle(players, color);
    const text = players.slice(1).map(p => ` ${p.name || p}`).join(", ");
    navigator.clipboard.writeText(`${groupName}- ${text}`)
      .then(() => setCopyStatus({ severity: "success", text: `${groupName} names copied.` }))
      .catch((error) => {
        console.error("Copy failed:", error);
        setCopyStatus({ severity: "error", text: "Could not copy. Your browser blocked clipboard access." });
      });
  };

  const sectionStyles = {
    mb: 3,
    p: { xs: 1.5, md: 2.5 },
    borderRadius: 2,
    backgroundColor: "background.paper",
    border: "1px solid rgba(15,23,42,0.08)",
    boxShadow: "0 18px 45px rgba(15,23,42,0.06)",
  };

  const renderGroupAccordion = (label, data) => {
    if (!data || Object.keys(data).length === 0) return null;

    const groups = getSortedGroups(data);
    const playerCount = groups.reduce((sum, color) => sum + Math.max(0, (data[color]?.length || 1) - 1), 0);
    return (
      <Accordion
        disableGutters
        slotProps={{ transition: { unmountOnExit: true } }}
        sx={{
          mb: 2,
          borderRadius: 2,
          overflow: "hidden",
          border: "1px solid rgba(15,23,42,0.08)",
          boxShadow: "0 12px 30px rgba(15,23,42,0.05)",
          "&:before": { display: "none" },
        }}
      >
        <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ bgcolor: "background.paper" }}>
          <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
            <Typography variant="h6" sx={{ fontWeight: 800, color: "text.primary" }}>{label}</Typography>
            <Typography variant="caption" color="text.secondary">{playerCount} players</Typography>
          </Box>
        </AccordionSummary>
        <AccordionDetails>
          {groups.map((color) => {
            const meta = data[color];
            if (!meta || meta.length <= 1) return null;

            const colorName = getGroupTitle(meta, color);
            const avgDamage = Math.round(meta[0]?.avgDamage || 0);
            const displayColor = getRenderableThresholdColor(color);

            return (
              <Paper key={color} elevation={0} sx={{ mb: 1.5, p: 1.5, bgcolor: alpha(displayColor, 0.35), borderRadius: 2, border: "1px solid rgba(15,23,42,0.06)", borderLeft: `6px solid ${displayColor}` }}>
                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1 }}>
                  <Typography variant="subtitle2" sx={{ ml: 0.5, fontWeight: 800 }}>
                    {colorName.toUpperCase()} - Avg Damage: {avgDamage}
                  </Typography>
                  <Tooltip title="Copy names">
                    <IconButton size="small" onClick={() => handleCopy(meta, color)} aria-label={`Copy ${colorName} names`}>
                      <ContentCopyIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Box>
                <Divider sx={{ my: 0.5 }} />
                <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>
                  {meta.slice(1).map((player) => (
                    <Box key={player.name || String(player)} sx={{ backgroundColor: "rgba(255,255,255,0.85)", px: 1.25, py: 0.5, borderRadius: 1, fontSize: 14, color: "text.primary", fontWeight: 700, border: "1px solid rgba(15,23,42,0.08)" }}>
                      {player.name || player}
                    </Box>
                  ))}
                </Stack>
              </Paper>
            );
          })}
        </AccordionDetails>
      </Accordion>
    );
  };

  if (loading) {
    return (
      <Stack spacing={1.5}>
        <Skeleton variant="rectangular" height={64} sx={{ borderRadius: 2 }} />
        <Skeleton variant="rectangular" height={64} sx={{ borderRadius: 2 }} />
        <Skeleton variant="rectangular" height={320} sx={{ borderRadius: 2 }} />
      </Stack>
    );
  }

  return (
    <Box>
      <PageHeader
        title="Formations"
        subtitle="Players grouped by damage threshold, plus editable tower and throne troop distributions."
      />

      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      {noThresholds && !loadError && (
        <Alert severity="info" sx={{ mb: 2 }}>
          No damage thresholds are set up yet, so players can't be grouped. Add thresholds in Data Upload → Configuration Settings.
        </Alert>
      )}

      {renderGroupAccordion("Final Archer Damage", groupedData)}
      {renderGroupAccordion("Final Cavalry Damage", groupedCavalryData)}
      {renderGroupAccordion("Final Siege Damage", groupedSiegeData)}
      {renderGroupAccordion("Average Damage", groupedAverageData)}

      <Box sx={{ ...sectionStyles, mt: 3 }}>
        <Typography variant="h5" sx={{ fontWeight: 900, mb: 0.5, color: "text.primary" }}>
          Tower Formation
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Editable tower troop distribution with saved formation values.
        </Typography>
        <FormationForm label="Tower Formation" formState={form1} setFormState={setForm1} isAdmin={isAdmin} onSaved={() => setTowerFormationRefresh((value) => value + 1)} />
        <FormationTable label="tower_formation" groupedData={groupedAverageData} isAdmin={isAdmin} recalculateToken={towerFormationRefresh} />
      </Box>

      <Box sx={sectionStyles}>
        <Typography variant="h5" sx={{ fontWeight: 900, mb: 0.5, color: "text.primary" }}>
          Throne Formation
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Editable throne troop distribution with the same saved calculation workflow.
        </Typography>
        <FormationForm label="Throne Formation" formState={form2} setFormState={setForm2} isAdmin={isAdmin} onSaved={() => setThroneFormationRefresh((value) => value + 1)} />
        <FormationTable label="throne_formation" groupedData={groupedAverageData} isAdmin={isAdmin} recalculateToken={throneFormationRefresh} />
      </Box>

      <Snackbar open={Boolean(copyStatus)} autoHideDuration={2500} onClose={() => setCopyStatus(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity={copyStatus?.severity || "success"} variant="filled" onClose={() => setCopyStatus(null)}>
          {copyStatus?.text}
        </Alert>
      </Snackbar>
    </Box>
  );
}
