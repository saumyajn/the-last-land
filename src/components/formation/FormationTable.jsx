import React, { useCallback, useEffect, useMemo, useState, useRef } from "react";
import {
  Box,
  InputBase,
  TextField,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
  Typography,
  Tooltip,
  IconButton,
  Button,
  useMediaQuery,
  Alert,
  Skeleton,
  Snackbar,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { db } from "../../utils/firebase";
import { doc, setDoc, getDoc } from "firebase/firestore";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { usePermissionSnackbar } from "../Permissions";
import { getRenderableThresholdColor, normalizeThresholds } from "../../utils/colorUtils";
import { getThresholdGroupLabel } from "../../utils/thresholdLabels";

const SAVE_DEBOUNCE_MS = 500;

// Lightweight bordered number input: the formation tables render ~140 of these,
// so they skip the heavier TextField wrappers.
const cellNumberSx = {
  width: "100%",
  minWidth: 0,
  border: "1px solid rgba(15,23,42,0.18)",
  borderRadius: 1,
  backgroundColor: "#fff",
  transition: "border-color 120ms ease, box-shadow 120ms ease",
  "&:hover": { borderColor: "rgba(15,23,42,0.4)" },
  "&.Mui-focused": { borderColor: "primary.main", boxShadow: "0 0 0 2px rgba(29,78,216,0.15)" },
  "& input": {
    px: 0.5,
    py: 0.75,
    textAlign: "center",
    fontSize: "0.8rem",
    fontVariantNumeric: "tabular-nums",
    MozAppearance: "textfield",
  },
  "& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button": { WebkitAppearance: "none", margin: 0 },
};

const troopValueFields = ["at10", "at9", "at8", "at7", "ct10", "ct9", "ct8", "ct7", "st10", "st9", "st8", "st7"];
const troopGroups = [
  { label: "Archers", fields: ["at10", "at9", "at8", "at7"] },
  { label: "Cavalry", fields: ["ct10", "ct9", "ct8", "ct7"] },
  { label: "Siege", fields: ["st10", "st9", "st8", "st7"] },
];
const killRoles = ["archer", "cavalry", "siege"];
const MathRound = (num) => Math.round(num * 2) / 2;
const toRatio = (value) => (parseFloat(value) || 0) / 100;

const getSavedOrCalculatedValue = (data, key, calculatedValue) => {
  if (data[key] === undefined || data[key] === null || data[key] === "") {
    return calculatedValue;
  }
  const value = parseFloat(data[key]);
  return Number.isNaN(value) ? calculatedValue : value;
};

const getMarchSize = (row) => troopValueFields.reduce((sum, field) => sum + (parseFloat(row[field]) || 0), 0);
const getTotal = (marchSize, count) => ((parseFloat(marchSize) || 0) * (parseFloat(count) || 0)).toFixed(2);
const formatNumber = (value) => {
  const number = parseFloat(value) || 0;
  return Number.isInteger(number) ? String(number) : number.toFixed(2);
};

const getZeroTroopValues = () => ({
  troops: 0,
  at10: 0,
  at9: 0,
  at8: 0,
  at7: 0,
  ct10: 0,
  ct9: 0,
  ct8: 0,
  ct7: 0,
  st10: 0,
  st9: 0,
  st8: 0,
  st7: 0,
  marchSize: 0,
  total: 0,
});

const buildFormationPayload = (rows) => {
  const payload = {};
  rows.forEach(row => {
    payload[row.group] = {
      avgDamage: row.damage,
      count: row.count,
      troops: row.troops,
      at10: row.at10,
      at9: row.at9,
      at8: row.at8,
      at7: row.at7,
      ct10: row.ct10,
      ct9: row.ct9,
      ct8: row.ct8,
      ct7: row.ct7,
      st10: row.st10,
      st9: row.st9,
      st8: row.st8,
      st7: row.st7,
      marchSize: row.marchSize,
      total: row.total
    };
  });
  return payload;
};

const buildKillPayload = (killData) => ({
  archer: {
    troops: killData.archerTroops,
    multiplier: killData.archerMultiplier,
    guardsKilled: killData.archerGuardKills,
  },
  cavalry: {
    troops: killData.cavalryTroops,
    multiplier: killData.cavalryMultiplier,
    guardsKilled: killData.cavalryGuardKills,
  },
  siege: {
    troops: killData.siegeTroops,
    multiplier: killData.siegeMultiplier,
    guardsKilled: killData.siegeGuardKills,
  },
  totalGuards: killData.totalGuards,
  totalGuardKills: killData.totalGuardKills,
});

const calculateKillTable = (settingData = {}, savedKillData = {}) => {
  const damageTroops = parseFloat(settingData.damage_troops || 0) || 0;
  const totalGuards = parseFloat(settingData.guards || 0) || 0;
  const archerPercent =
    (parseFloat(settingData.at10) || 0) +
    (parseFloat(settingData.at9) || 0) +
    (parseFloat(settingData.at8) || 0) +
    (parseFloat(settingData.at7) || 0);
  const cavalryPercent =
    (parseFloat(settingData.ct10) || 0) +
    (parseFloat(settingData.ct9) || 0) +
    (parseFloat(settingData.ct8) || 0) +
    (parseFloat(settingData.ct7) || 0);
  const siegePercent =
    (parseFloat(settingData.st10) || 0) +
    (parseFloat(settingData.st9) || 0) +
    (parseFloat(settingData.st8) || 0) +
    (parseFloat(settingData.st7) || 0);

  const archerTroops = (archerPercent / 100) * damageTroops;
  const cavalryTroops = (cavalryPercent / 100) * damageTroops;
  const siegeTroops = (siegePercent / 100) * damageTroops;
  const archerMultiplier = savedKillData.archer?.multiplier ?? savedKillData.archerMultiplier ?? "";
  const cavalryMultiplier = savedKillData.cavalry?.multiplier ?? savedKillData.cavalryMultiplier ?? "";
  const siegeMultiplier = savedKillData.siege?.multiplier ?? savedKillData.siegeMultiplier ?? "";
  const archerGuardKills = archerTroops * (parseFloat(archerMultiplier) || 0);
  const cavalryGuardKills = cavalryTroops * (parseFloat(cavalryMultiplier) || 0);
  const siegeGuardKills = siegeTroops * (parseFloat(siegeMultiplier) || 0);

  return {
    archerTroops,
    cavalryTroops,
    siegeTroops,
    archerMultiplier,
    cavalryMultiplier,
    siegeMultiplier,
    archerGuardKills,
    cavalryGuardKills,
    siegeGuardKills,
    totalGuards,
    totalGuardKills: archerGuardKills + cavalryGuardKills + siegeGuardKills,
  };
};

export default function FormationTable({ label, groupedData = null, isAdmin, type, recalculateToken = 0 }) {
  const theme = useTheme();
  const isCompact = useMediaQuery(theme.breakpoints.down("lg"));
  const isNarrowGuard = useMediaQuery(theme.breakpoints.down("md"));
  const [totalTroopValue, setTotalTroopValue] = useState(0);
  const [ratios, setRatios] = useState({ at10: 0, at9: 0, at8: 0, at7: 0, ct10: 0, ct9: 0, ct8: 0, ct7: 0, st10: 0, st9: 0, st8: 0, st7: 0 });
  const [rows, setRows] = useState([]);
  const [killData, setKillData] = useState(() => calculateKillTable());
  const [isEdited, setIsEdited] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [thresholdList, setThresholdList] = useState([]);
  const [countDrafts, setCountDrafts] = useState({});
  const [copyStatus, setCopyStatus] = useState(null);
  const pendingRowsRef = useRef(null);
  const pendingKillsRef = useRef(null);
  const killSaveTimer = useRef(null);
  const previousGroupedData = useRef(null);
  const previousRecalculateToken = useRef(recalculateToken);
  const { showNoPermission } = usePermissionSnackbar();

  const settingDocName = useMemo(
    () => label.toLowerCase().includes("throne") ? "throne_formation" : "tower_formation",
    [label]
  );
  const killsDocName = useMemo(
    () => label.toLowerCase().includes("throne") ? "throne_kills" : "tower_kills",
    [label]
  );


  const loadFormationData = useCallback(async () => {
    try {

      const [settingSnap, formationSnap, thresholdsSnap, killsSnap] = await Promise.all([
        getDoc(doc(db, "settings", settingDocName)),
        getDoc(doc(db, "formation", `${label}`)),
        getDoc(doc(db, "settings", "thresholds")),
        getDoc(doc(db, "formation", killsDocName))
      ]);

      const settingData = settingSnap.exists() ? settingSnap.data() : {};
      const formationData = formationSnap.exists() ? formationSnap.data() : {};
      const thresholdData = thresholdsSnap.exists() ? normalizeThresholds(thresholdsSnap.data().thresholds) : [];
      const nextKillData = calculateKillTable(settingData, killsSnap.exists() ? killsSnap.data() : {});
      // Unnamed thresholds are keyed by color, so fall back to the color for ordering.
      const colorOrder = thresholdData.map(t => t.name || t.color);
      const shouldForceRecalculate = previousRecalculateToken.current !== recalculateToken;

      const totalTroops = parseFloat(settingData.damage_troops || 0);

      setTotalTroopValue(totalTroops);
      setRatios({
        at10: toRatio(settingData.at10),
        at9: toRatio(settingData.at9),
        at8: toRatio(settingData.at8),
        at7: toRatio(settingData.at7),
        ct10: toRatio(settingData.ct10),
        ct9: toRatio(settingData.ct9),
        ct8: toRatio(settingData.ct8),
        ct7: toRatio(settingData.ct7),
        st10: toRatio(settingData.st10),
        st9: toRatio(settingData.st9),
        st8: toRatio(settingData.st8),
        st7: toRatio(settingData.st7),
      });

      const totalDamage = Object.values(formationData).reduce(
        (sum, item) => (!isNaN(item.avgDamage) && item.avgDamage > 0)
          ? sum + item.avgDamage * (item.count || 0)
          : sum,
        0
      );
      let formattedRows = Object.entries(formationData).map(([group, data]) => {
        const count = data.count || 0;
        const damage = data.avgDamage || 0;
        const share = totalDamage > 0 && damage > 0 ? (damage) / totalDamage : 0;
        const troops = parseFloat((totalTroops * share).toFixed(2));

        const calculatedAt10 = MathRound((troops * (settingData.at10 || 0) / 100) / 1000);
        const calculatedAt9 = MathRound((troops * (settingData.at9 || 0) / 100) / 1000);
        const calculatedAt8 = MathRound((troops * (settingData.at8 || 0) / 100) / 1000);
        const calculatedAt7 = MathRound((troops * (settingData.at7 || 0) / 100) / 1000);

        const calculatedCt10 = MathRound((troops * (settingData.ct10 || 0) / 100) / 1000);
        const calculatedCt9 = MathRound((troops * (settingData.ct9 || 0) / 100) / 1000);
        const calculatedCt8 = MathRound((troops * (settingData.ct8 || 0) / 100) / 1000);
        const calculatedCt7 = MathRound((troops * (settingData.ct7 || 0) / 100) / 1000);
        const calculatedSt10 = MathRound((troops * (settingData.st10 || 0) / 100) / 1000);
        const calculatedSt9 = MathRound((troops * (settingData.st9 || 0) / 100) / 1000);
        const calculatedSt8 = MathRound((troops * (settingData.st8 || 0) / 100) / 1000);
        const calculatedSt7 = MathRound((troops * (settingData.st7 || 0) / 100) / 1000);

        const at10 = shouldForceRecalculate ? calculatedAt10 : getSavedOrCalculatedValue(data, "at10", calculatedAt10);
        const at9 = shouldForceRecalculate ? calculatedAt9 : getSavedOrCalculatedValue(data, "at9", calculatedAt9);
        const at8 = shouldForceRecalculate ? calculatedAt8 : getSavedOrCalculatedValue(data, "at8", calculatedAt8);
        const at7 = shouldForceRecalculate ? calculatedAt7 : getSavedOrCalculatedValue(data, "at7", calculatedAt7);
        const ct10 = shouldForceRecalculate ? calculatedCt10 : getSavedOrCalculatedValue(data, "ct10", calculatedCt10);
        const ct9 = shouldForceRecalculate ? calculatedCt9 : getSavedOrCalculatedValue(data, "ct9", calculatedCt9);
        const ct8 = shouldForceRecalculate ? calculatedCt8 : getSavedOrCalculatedValue(data, "ct8", calculatedCt8);
        const ct7 = shouldForceRecalculate ? calculatedCt7 : getSavedOrCalculatedValue(data, "ct7", calculatedCt7);
        const st10 = shouldForceRecalculate ? calculatedSt10 : getSavedOrCalculatedValue(data, "st10", calculatedSt10);
        const st9 = shouldForceRecalculate ? calculatedSt9 : getSavedOrCalculatedValue(data, "st9", calculatedSt9);
        const st8 = shouldForceRecalculate ? calculatedSt8 : getSavedOrCalculatedValue(data, "st8", calculatedSt8);
        const st7 = shouldForceRecalculate ? calculatedSt7 : getSavedOrCalculatedValue(data, "st7", calculatedSt7);

        const marchSize = getMarchSize({ at10, at9, at8, at7, ct10, ct9, ct8, ct7, st10, st9, st8, st7 });

        return {
          group,
          damage,
          count,
          troops: isNaN(troops) ? 0 : troops,
          at10, at9, at8, at7,
          ct10, ct9, ct8, ct7,
          st10, st9, st8, st7,
          marchSize,
          total: getTotal(marchSize, count)
        };
      });

      if (groupedData && Object.keys(groupedData).length > 0) {
        const groupedRows = Object.entries(groupedData).map(([color, data]) => {
          const group = data[0]?.colorName || color;
          const avgObj = data.find(d => typeof d === 'object' && 'avgDamage' in d);
          const avgDamage = parseFloat(avgObj?.avgDamage || 0);
          const isValid = !isNaN(avgDamage) && avgDamage > 0;
          return {
            group,
            damage: isValid ? avgDamage : 0,
            isUpdated: isValid
          };
        });

        groupedRows.forEach((newRow) => {
          const idx = formattedRows.findIndex(r => r.group === newRow.group);
          if (idx !== -1) {
            formattedRows[idx] = {
              ...formattedRows[idx],
              damage: newRow.damage,
              ...(newRow.isUpdated ? {} : getZeroTroopValues()),
            };
          } else if (idx === -1) {
            formattedRows.push({
              group: newRow.group,
              damage: newRow.damage,
              count: newRow.isUpdated ? 1 : 0,
              ...getZeroTroopValues(),
            });
          }
        });

        previousGroupedData.current = groupedData;
      }

      formattedRows.sort((a, b) => colorOrder.indexOf(b.group) - colorOrder.indexOf(a.group));
      setThresholdList(thresholdData);
      setCountDrafts({});
      setRows(formattedRows);
      setKillData(nextKillData);
      setIsEdited(false);
      if ((shouldForceRecalculate || groupedData) && isAdmin) {
        await setDoc(doc(db, "formation", `${label}`), buildFormationPayload(formattedRows));
      }
      if ((shouldForceRecalculate || !killsSnap.exists()) && isAdmin) {
        await setDoc(doc(db, "formation", killsDocName), buildKillPayload(nextKillData));
      }
      setSaveError("");
      previousRecalculateToken.current = recalculateToken;
    } catch (err) {
      console.error("Error fetching formation:", err);
      setSaveError("Formation data could not be loaded or saved. Please reload and try again.");
    } finally {
      setLoaded(true);
    }
  }, [groupedData, isAdmin, killsDocName, label, recalculateToken, settingDocName]);

  useEffect(() => {
    loadFormationData();
  }, [loadFormationData]);

  const handleReload = () => {
    loadFormationData();
  };

  const handleChange = (idx, value) => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }
    const count = parseInt(value);
    if (isNaN(count) || count < 0) return;

    const updated = rows.map((row) => ({ ...row }));
    updated[idx].count = count;
    const totalDamage = updated.reduce((sum, row) => (!isNaN(row.damage) && row.damage > 0)
      ? sum + row.damage * row.count : sum, 0);

    updated.forEach(row => {
      const share = totalDamage > 0 && row.damage > 0 ? (row.damage) / totalDamage : 0;
      const troops = parseFloat((totalTroopValue * share).toFixed(2));
      row.troops = isNaN(troops) ? 0 : troops;
      row.at10 = MathRound(troops * ratios.at10 / 1000);
      row.at9 = MathRound(troops * ratios.at9 / 1000);
      row.at8 = MathRound(troops * ratios.at8 / 1000);
      row.at7 = MathRound(troops * ratios.at7 / 1000);
      row.ct10 = MathRound(troops * ratios.ct10 / 1000);
      row.ct9 = MathRound(troops * ratios.ct9 / 1000);
      row.ct8 = MathRound(troops * ratios.ct8 / 1000);
      row.ct7 = MathRound(troops * ratios.ct7 / 1000);
      row.st10 = MathRound(troops * ratios.st10 / 1000);
      row.st9 = MathRound(troops * ratios.st9 / 1000);
      row.st8 = MathRound(troops * ratios.st8 / 1000);
      row.st7 = MathRound(troops * ratios.st7 / 1000);
      row.marchSize = getMarchSize(row);
      row.total = getTotal(row.marchSize, row.count);
    });

    setRows(updated);
    setIsEdited(true);
  };

  const handleCountInput = (idx, value) => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }
    setCountDrafts((prev) => ({ ...prev, [idx]: value }));
    if (value !== "") handleChange(idx, value);
  };

  const handleCountBlur = (idx) => {
    setCountDrafts((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
  };

  const handleTroopValueChange = (idx, field, value) => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }

    const numericValue = parseFloat(value);
    if (value !== "" && (Number.isNaN(numericValue) || numericValue < 0)) return;

    const updated = rows.map((row, rowIndex) => {
      if (rowIndex !== idx) return row;

      const next = {
        ...row,
        [field]: value === "" ? "" : numericValue
      };
      next.marchSize = getMarchSize(next);
      next.total = getTotal(next.marchSize, next.count);
      return next;
    });

    setRows(updated);
    setIsEdited(true);
  };

  const handleKillMultiplierChange = (field) => async (event) => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }

    const value = event.target.value;
    const numericValue = parseFloat(value);
    if (value !== "" && (Number.isNaN(numericValue) || numericValue < 0)) return;

    const nextKillData = calculateKillTable(
      {
        damage_troops: totalTroopValue,
        at10: ratios.at10 * 100,
        at9: ratios.at9 * 100,
        at8: ratios.at8 * 100,
        at7: ratios.at7 * 100,
        ct10: ratios.ct10 * 100,
        ct9: ratios.ct9 * 100,
        ct8: ratios.ct8 * 100,
        ct7: ratios.ct7 * 100,
        st10: ratios.st10 * 100,
        st9: ratios.st9 * 100,
        st8: ratios.st8 * 100,
        st7: ratios.st7 * 100,
      },
      {
        archer: {
          multiplier: field === "archerMultiplier" ? value : killData.archerMultiplier,
        },
        cavalry: {
          multiplier: field === "cavalryMultiplier" ? value : killData.cavalryMultiplier,
        },
        siege: {
          multiplier: field === "siegeMultiplier" ? value : killData.siegeMultiplier,
        },
      }
    );

    setKillData(nextKillData);
    pendingKillsRef.current = buildKillPayload(nextKillData);
    clearTimeout(killSaveTimer.current);
    killSaveTimer.current = setTimeout(saveKills, SAVE_DEBOUNCE_MS);
  };

  async function saveKills() {
    const payload = pendingKillsRef.current;
    if (!payload) return;
    pendingKillsRef.current = null;
    try {
      await setDoc(doc(db, "formation", killsDocName), payload);
      setSaveError("");
    } catch (error) {
      console.error("Error saving kill table:", error);
      setSaveError("Guard-kill values could not be saved. Change the multiplier to retry.");
    }
  }

  useEffect(() => {
    if (!isAdmin || !isEdited) return undefined;
    pendingRowsRef.current = buildFormationPayload(rows);
    const uploadToFirestore = async () => {
      const payload = pendingRowsRef.current;
      if (!payload) return;
      pendingRowsRef.current = null;
      try {
        await setDoc(doc(db, "formation", `${label}`), payload);
        if (process.env.NODE_ENV === "development") {
          console.log("Formation data uploaded successfully.");
        }
        setIsEdited(false);
        setSaveError("");
      } catch (error) {
        console.error("Error uploading formation data:", error);
        setSaveError("Formation rows could not be saved. Change a value to retry.");
      }
    };
    // Wait for typing to pause instead of writing on every keystroke.
    const timer = setTimeout(uploadToFirestore, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [rows, label, isAdmin, isEdited, type]);

  // Flush edits that are still waiting on the debounce if the page is left.
  const flushRef = useRef({ label, killsDocName });
  useEffect(() => { flushRef.current = { label, killsDocName }; }, [label, killsDocName]);
  useEffect(() => {
    const rowsRef = pendingRowsRef;
    const killsRef = pendingKillsRef;
    const timerRef = killSaveTimer;
    return () => {
      clearTimeout(timerRef.current);
      const { label: docLabel, killsDocName: killsDoc } = flushRef.current;
      if (rowsRef.current) setDoc(doc(db, "formation", `${docLabel}`), rowsRef.current).catch((error) => console.error("Error saving formation rows:", error));
      if (killsRef.current) setDoc(doc(db, "formation", killsDoc), killsRef.current).catch((error) => console.error("Error saving kill table:", error));
    };
  }, []);

  const getGroupLabel = (group) => getThresholdGroupLabel(group, thresholdList);
  const getGroupColor = (group) => {
    const match = thresholdList.find((t) => t.name === group || t.color === group);
    return match ? getRenderableThresholdColor(match.color) : null;
  };

  const handleCopy = (row) => {
    const text = `${getGroupLabel(row.group)}- Archers-${row.at10}k-${row.at9}k-${row.at8}k-${row.at7}k.. Cavalry-${row.ct10}k-${row.ct9}k-${row.ct8}k-${row.ct7}k.. Siege-${row.st10}k-${row.st9}k-${row.st8}k-${row.st7}k`;
    const result = navigator.clipboard.writeText(text);
    Promise.resolve(result)
      .then(() => setCopyStatus({ severity: "success", text: `${getGroupLabel(row.group)} values copied.` }))
      .catch((error) => {
        console.error("Copy failed:", error);
        setCopyStatus({ severity: "error", text: "Could not copy. Your browser blocked clipboard access." });
      });
  };
  const totalDamage = rows.reduce((sum, row) => sum + row.damage * row.count, 0).toFixed(2);
  const totalColumnSum = rows.reduce((sum, row) => sum + (parseFloat(row.total) || 0), 0).toFixed(2);
  const renderTroopInput = (row, idx, field) => (
    <InputBase
      type="number"
      value={row[field]}
      onChange={(e) => handleTroopValueChange(idx, field, e.target.value)}
      inputProps={{ min: 0, step: 0.5, "aria-label": `${field.toUpperCase()} for ${getGroupLabel(row.group)}` }}
      sx={cellNumberSx}
    />
  );
  const renderCountInput = (row, idx) => (
    <InputBase
      type="number"
      value={countDrafts[idx] ?? row.count}
      onChange={(e) => handleCountInput(idx, e.target.value)}
      onBlur={() => handleCountBlur(idx)}
      inputProps={{ min: 0, step: 1, "aria-label": `Count for ${getGroupLabel(row.group)}` }}
      sx={cellNumberSx}
    />
  );
  const renderKillMultiplier = (role) => (
    <TextField
      type="number"
      value={killData[`${role}Multiplier`]}
      onChange={handleKillMultiplierChange(`${role}Multiplier`)}
      onBlur={() => { if (pendingKillsRef.current) { clearTimeout(killSaveTimer.current); saveKills(); } }}
      size="small"
      inputProps={{ min: 0, step: 0.1, "aria-label": `${role[0].toUpperCase()}${role.slice(1)} guard-kill multiplier` }}
      sx={{ width: "100%", maxWidth: 92 }}
    />
  );
  const renderGroupName = (group) => {
    const swatch = getGroupColor(group);
    return (
      <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}>
        {swatch && <Box component="span" sx={{ width: 10, height: 10, borderRadius: "50%", backgroundColor: swatch, border: "1px solid rgba(15,23,42,0.2)", flexShrink: 0 }} />}
        <span>{getGroupLabel(group)}</span>
      </Box>
    );
  };
  const renderCopyButton = (row) => (
    <Tooltip title="Copy values">
      <IconButton size="small" onClick={() => handleCopy(row)} aria-label={`Copy ${getGroupLabel(row.group)} values`}>
        <ContentCopyIcon fontSize="small" />
      </IconButton>
    </Tooltip>
  );

  return (
    <Box sx={{ mt: 2 }}>
      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
      <Paper
        elevation={0}
        sx={{
          p: { xs: 1.25, md: 2 },
          mb: 2,
          borderRadius: 3,
          backgroundColor: "#ffffff",
          border: "1px solid rgba(15,23,42,0.08)",
        }}
      >
        <Box sx={{ mb: 2, display: "flex", justifyContent: "space-between", alignItems: { xs: "flex-start", sm: "center" }, gap: 1.5, flexDirection: { xs: "column", sm: "row" } }}>
          <Typography variant="h6">
            Total Damage: {Number(totalDamage).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Typography>
          <Button variant="outlined" color="secondary" size="small" onClick={handleReload}>
            Reload Data
          </Button>
        </Box>

        {loaded && rows.length === 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>
            No damage groups yet. Set up thresholds in Data Upload → Configuration Settings, then press Reload Data.
          </Alert>
        )}
        {!loaded && (
          <Box sx={{ display: "grid", gap: 1 }}>
            <Skeleton variant="rectangular" height={36} />
            <Skeleton variant="rectangular" height={36} />
            <Skeleton variant="rectangular" height={36} />
          </Box>
        )}
        {loaded && !isCompact && <TableContainer sx={{ maxHeight: "72dvh", borderRadius: 2, border: "1px solid rgba(15,23,42,0.08)", overflowX: "auto" }}>
          <Table size="small" sx={{
            width: "100%",
            minWidth: 1180,
            tableLayout: "fixed",
            borderCollapse: "separate",
            borderSpacing: 0,
            '& td, & th': {
              border: '1px solid #ddd',
              p: 0.5,
              overflowWrap: 'anywhere',
              fontVariantNumeric: 'tabular-nums',
            },
          }}>
            <colgroup>
              <col style={{ width: "9%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "8%" }} />
              {troopValueFields.map(field => <col key={field} style={{ width: "4.4%" }} />)}
              <col style={{ width: "7%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "4.2%" }} />
            </colgroup>
            <TableHead>
              <TableRow>
                <TableCell rowSpan={2} sx={{ position: "sticky", left: 0, zIndex: 3, backgroundColor: "#f8fafc" }}><b>Group</b></TableCell>
                <TableCell rowSpan={2}><b>Avg Damage</b></TableCell>
                <TableCell rowSpan={2}><b>Count</b></TableCell>
                <TableCell rowSpan={2}><b>Troops</b></TableCell>

                <TableCell colSpan={4} align="center"><b>Archers</b></TableCell>
                <TableCell colSpan={4} align="center"><b>Cavalry</b></TableCell>
                <TableCell colSpan={4} align="center"><b>Siege</b></TableCell>

                <TableCell rowSpan={2}><b>March Size</b></TableCell>
                <TableCell rowSpan={2}><b>Total</b></TableCell>
                <TableCell rowSpan={2}></TableCell>
              </TableRow>
              <TableRow>
                <TableCell><b>T10</b></TableCell>
                <TableCell><b>T9</b></TableCell>
                <TableCell><b>T8</b></TableCell>
                <TableCell><b>T7</b></TableCell>

                <TableCell><b>T10</b></TableCell>
                <TableCell><b>T9</b></TableCell>
                <TableCell><b>T8</b></TableCell>
                <TableCell><b>T7</b></TableCell>

                <TableCell><b>T10</b></TableCell>
                <TableCell><b>T9</b></TableCell>
                <TableCell><b>T8</b></TableCell>
                <TableCell><b>T7</b></TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {rows.map((row, idx) => (
                <TableRow key={idx} hover>
                  <TableCell sx={{ position: "sticky", left: 0, zIndex: 1, backgroundColor: "#fff" }}>{renderGroupName(row.group)}</TableCell>
                  <TableCell>{row.damage}</TableCell>
                  <TableCell>{renderCountInput(row, idx)}</TableCell>
                  <TableCell>{row.troops}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "at10")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "at9")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "at8")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "at7")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "ct10")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "ct9")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "ct8")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "ct7")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "st10")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "st9")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "st8")}</TableCell>
                  <TableCell>{renderTroopInput(row, idx, "st7")}</TableCell>

                  <TableCell>{row.marchSize}</TableCell>
                  <TableCell>{row.total}</TableCell>
                  <TableCell>{renderCopyButton(row)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={17} align="right" sx={{ fontWeight: 900, backgroundColor: "#f8fafc", color: "text.primary" }}>
                  Total Column Sum
                </TableCell>
                <TableCell sx={{ fontWeight: 900, backgroundColor: "#f8fafc", color: "text.primary", fontVariantNumeric: "tabular-nums" }}>
                  {totalColumnSum}
                </TableCell>
                <TableCell sx={{ backgroundColor: "#f8fafc" }} />
              </TableRow>
            </TableFooter>
          </Table>
        </TableContainer>}

        {loaded && isCompact && <Box sx={{ borderTop: "1px solid rgba(15,23,42,0.12)" }}>
          {rows.map((row, idx) => (
            <Box key={row.group} sx={{ py: 1.5, borderBottom: "1px solid rgba(15,23,42,0.12)" }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1 }}>
                <Typography variant="subtitle2" component="div" sx={{ fontWeight: 800 }}>{renderGroupName(row.group)}</Typography>
                {renderCopyButton(row)}
              </Box>
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1, mb: 1.5 }}>
                <Box><Typography variant="caption" color="text.secondary">Avg Damage</Typography><Typography variant="body2">{row.damage}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Count</Typography>{renderCountInput(row, idx)}</Box>
                <Box><Typography variant="caption" color="text.secondary">Troops</Typography><Typography variant="body2">{row.troops}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">March Size</Typography><Typography variant="body2">{row.marchSize}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Total</Typography><Typography variant="body2">{row.total}</Typography></Box>
              </Box>
              {troopGroups.map(({ label: groupLabel, fields }) => (
                <Box key={groupLabel} sx={{ mb: 1 }}>
                  <Typography variant="caption" sx={{ fontWeight: 800 }}>{groupLabel}</Typography>
                  <Box sx={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 0.5 }}>
                    {fields.map(field => (
                      <Box key={field} sx={{ minWidth: 0 }}>
                        <Typography variant="caption" color="text.secondary">{field.slice(1).toUpperCase()}</Typography>
                        {renderTroopInput(row, idx, field)}
                      </Box>
                    ))}
                  </Box>
                </Box>
              ))}
            </Box>
          ))}
          <Box sx={{ display: "flex", justifyContent: "space-between", py: 1.5, fontWeight: 900 }}>
            <Typography variant="body2" sx={{ fontWeight: 900 }}>Total Column Sum</Typography>
            <Typography variant="body2" sx={{ fontWeight: 900 }}>{totalColumnSum}</Typography>
          </Box>
        </Box>}
      </Paper>

      <Paper
        elevation={0}
        sx={{
          p: { xs: 1.25, md: 2 },
          mb: 2,
          borderRadius: 3,
          backgroundColor: "#ffffff",
          border: "1px solid rgba(15,23,42,0.08)",
        }}
      >
        <Box sx={{ mb: 2 }}>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>
            Guard Kills Possible
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Troops are calculated from the formation percentages and damage troops. Multipliers are editable and saved.
          </Typography>
        </Box>

        {!isNarrowGuard && <TableContainer sx={{ borderRadius: 2, border: "1px solid rgba(15,23,42,0.08)" }}>
          <Table size="small" sx={{ width: "100%", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: "28%" }} />
              {killRoles.map(role => <col key={role} style={{ width: "16%" }} />)}
              <col style={{ width: "24%" }} />
            </colgroup>
            <TableHead>
              <TableRow>
                <TableCell><b>Metric</b></TableCell>
                <TableCell align="center"><b>Archer</b></TableCell>
                <TableCell align="center"><b>Cavalry</b></TableCell>
                <TableCell align="center"><b>Siege</b></TableCell>
                <TableCell align="center"><b>Total Guard Kills</b></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell>Troops</TableCell>
                <TableCell align="center">{formatNumber(killData.archerTroops)}</TableCell>
                <TableCell align="center">{formatNumber(killData.cavalryTroops)}</TableCell>
                <TableCell align="center">{formatNumber(killData.siegeTroops)}</TableCell>
                <TableCell align="center">-</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Multiplier</TableCell>
                {killRoles.map(role => <TableCell key={role} align="center">{renderKillMultiplier(role)}</TableCell>)}
                <TableCell align="center">-</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Guards That Can Be Killed</TableCell>
                <TableCell align="center">{formatNumber(killData.archerGuardKills)}</TableCell>
                <TableCell align="center">{formatNumber(killData.cavalryGuardKills)}</TableCell>
                <TableCell align="center">{formatNumber(killData.siegeGuardKills)}</TableCell>
                <TableCell align="center" sx={{ fontWeight: 900, backgroundColor: "#f8fafc", fontVariantNumeric: "tabular-nums" }}>
                  {formatNumber(killData.totalGuardKills)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </TableContainer>}

        {isNarrowGuard && <Box sx={{ borderTop: "1px solid rgba(15,23,42,0.12)" }}>
          {killRoles.map(role => (
            <Box key={role} sx={{ py: 1.25, borderBottom: "1px solid rgba(15,23,42,0.12)" }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 800, textTransform: "capitalize", mb: 0.5 }}>{role}</Typography>
              <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 1, alignItems: "start" }}>
                <Box><Typography variant="caption" color="text.secondary">Troops</Typography><Typography variant="body2">{formatNumber(killData[`${role}Troops`])}</Typography></Box>
                <Box><Typography variant="caption" color="text.secondary">Multiplier</Typography>{renderKillMultiplier(role)}</Box>
                <Box><Typography variant="caption" color="text.secondary">Guard Kills</Typography><Typography variant="body2">{formatNumber(killData[`${role}GuardKills`])}</Typography></Box>
              </Box>
            </Box>
          ))}
          <Box sx={{ display: "flex", justifyContent: "space-between", gap: 1, pt: 1.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 900 }}>Total Guard Kills</Typography>
            <Typography variant="body2" sx={{ fontWeight: 900 }}>{formatNumber(killData.totalGuardKills)}</Typography>
          </Box>
        </Box>}
      </Paper>
      <Snackbar open={Boolean(copyStatus)} autoHideDuration={2500} onClose={() => setCopyStatus(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity={copyStatus?.severity || "success"} variant="filled" onClose={() => setCopyStatus(null)}>
          {copyStatus?.text}
        </Alert>
      </Snackbar>
    </Box>
  );

}
