import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, Suspense } from "react";
import { doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore';
import Snackbar from "@mui/material/Snackbar";
import MuiAlert from "@mui/material/Alert";
import {
    Box, Typography, Table, TableBody, TableCell, TableContainer, InputAdornment, CircularProgress,
    TableHead, TableRow, Paper, IconButton, TextField, InputBase, Stack, Grid, Dialog, DialogTitle, DialogContent, DialogContentText, DialogActions, Button, Skeleton, Tooltip, Divider, TableSortLabel,
    Accordion, AccordionSummary, AccordionDetails
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import ArrowRightIcon from "@mui/icons-material/ArrowRight";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SettingsIcon from '@mui/icons-material/Settings';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import SearchIcon from '@mui/icons-material/Search';
import AddIcon from '@mui/icons-material/Add';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';
import { getNumber, buildCopyableTable, removePercentage } from "../../utils/calcs";
import { db } from '../../utils/firebase';
import { usePermissionSnackbar } from "../Permissions";
import { getColorByThreshold, getReadableTextColor, getRenderableThresholdColor, normalizeThresholds } from "../../utils/colorUtils";
import { calculateStatOutputs, getPlayerMultiplier } from "../../utils/statCalculations";
import { STAT_WEIGHT_KEYS, normalizeStatWeights } from "../../utils/appConstants";
import { cleanPlayerName, getPlayerNameError } from "../../utils/playerNames";
import DamageCharts from "./DamageCharts";

const columnGroups = [
    { label: "Troop", keys: ["Troop Attack", "Troop Health", "Troop Defense", "Troop Damage", "Troop Damage Received", "Troop Attack Blessing", "Troop Protection Blessing"] },

    { label: "Cavalry", keys: ["Cavalry Attack", "Cavalry Health", "Cavalry Defense", "Cavalry Damage", "Cavalry Damage Received", "Cavalry Attack Blessing", "Cavalry Protection Blessing"] },
    { label: "Archer", keys: ["Archer Attack", "Archer Health", "Archer Defense", "Archer Damage", "Archer Damage Received", "Archer Attack Blessing", "Archer Protection Blessing"] },
    { label: "Siege", keys: ["Siege Attack", "Siege Health", "Siege Defense", "Siege Damage", "Siege Damage Received", "Siege Attack Blessing", "Siege Protection Blessing"] }
];

const extraColumns = [
    { label: 'Lethal Hit Rate', key: 'Lethal Hit Rate' },
    { label: "Multiplier", key: "Multiplier" },
    { label: "Archer Atlantis", key: "Archer Atlantis" },
    { label: "Cavalry Atlantis", key: "Cavalry Atlantis" },
    { label: "Siege Atlantis", key: "Siege Atlantis" },
    { label: "Final Archer", key: "Final Archer Damage" },
    { label: "Final Cavalry", key: "Final Cavalry Damage" },
    { label: "Final Siege", key: "Final Siege Damage" },
    { label: "Avg Damage", key: "Average Damage" },
    { label: "Actions", key: "Actions" }
];
const weightKeysOrder = STAT_WEIGHT_KEYS;
const SORTABLE_COLUMNS = new Set(["Average Damage"]);
const NAME_COLUMN_WIDTH = 150;
// UI-only fields that must never be written to Firestore.
const TRANSIENT_KEYS = ["tempName"];
const stripTransient = (player = {}) => {
    const clean = { ...player };
    TRANSIENT_KEYS.forEach((key) => delete clean[key]);
    return clean;
};

// Table cells use the lightweight InputBase (no FormControl/label wrappers) because
// the table renders dozens of inputs per row.
const cellInputSx = {
    fontSize: '0.875rem',
    borderRadius: 1,
    borderBottom: '1px dashed transparent',
    transition: 'background-color 120ms ease',
    '&:hover': { backgroundColor: 'rgba(29,78,216,0.06)', borderBottomColor: 'rgba(29,78,216,0.35)' },
    '&.Mui-focused': { backgroundColor: 'rgba(29,78,216,0.1)', borderBottomColor: 'primary.main' },
    '&.Mui-error': { boxShadow: 'inset 0 0 0 1px rgba(220,38,38,0.45)' },
    '& input': { padding: '4px 6px' },
    '& input[type=number]': { MozAppearance: 'textfield' },
    '& input::-webkit-outer-spin-button, & input::-webkit-inner-spin-button': { WebkitAppearance: 'none', margin: 0 },
};

const blurOnEnter = (event) => {
    if (event.key === "Enter") event.currentTarget.querySelector("input")?.blur();
};

const CleanInput = ({ value, onChange, onBlur, onKeyDown, width = '75px', inputProps, error, align = 'center', bold = false, type }) => (
    <InputBase
        value={value}
        type={type}
        onChange={onChange}
        onBlur={onBlur}
        onKeyDown={(event) => {
            blurOnEnter(event);
            onKeyDown?.(event);
        }}
        error={error}
        inputProps={inputProps}
        sx={{ ...cellInputSx, width, '& input': { padding: '4px 6px', textAlign: align, fontWeight: bold ? 700 : 400 } }}
    />
);

// Plain native select: far lighter than MUI Select when repeated on every row.
const cellSelectSx = {
    font: 'inherit',
    fontSize: '0.875rem',
    color: 'text.primary',
    width: 64,
    py: 0.5,
    px: 0.5,
    border: '1px solid transparent',
    borderRadius: 1,
    backgroundColor: 'transparent',
    cursor: 'pointer',
    '&:hover': { backgroundColor: 'rgba(29,78,216,0.06)', borderColor: 'rgba(29,78,216,0.25)' },
    '&:focus-visible': { outline: '2px solid rgba(37,99,235,0.35)', outlineOffset: 1 },
};

export default function DataTable({ tableData = {}, desiredKeys = [], onDelete, onUpdate, isAdmin, statWeights = {}, setStatWeights }) {

    const [localData, setLocalData] = useState({});
    const [thresholds, setThresholds] = useState([]);

    const [renamePrompt, setRenamePrompt] = useState(null);
    const [renameBusy, setRenameBusy] = useState(false);
    const [deletePrompt, setDeletePrompt] = useState(null);
    const [deleteBusy, setDeleteBusy] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [archerOptions, setArcherOptions] = useState([]);
    const [cavalryOptions, setCavalryOptions] = useState([]);
    const [siegeOptions, setSiegeOptions] = useState([]);
    const [copySnackbarOpen, setCopySnackbarOpen] = useState(false);
    const [multiplierDrafts, setMultiplierDrafts] = useState({});
    const [multiplierError, setMultiplierError] = useState("");
    const [settingsError, setSettingsError] = useState("");
    const [sortConfig, setSortConfig] = useState({ key: "name", direction: "asc" });
    const [search, setSearch] = useState("");

    const [settingsOpen, setSettingsOpen] = useState(false);
    const [settingsSaving, setSettingsSaving] = useState(false);
    const settingsSnapshot = useRef(null);

    // Original behaviour: every stat group starts expanded; click a group header to collapse it.
    const [expandedGroups, setExpandedGroups] = useState(() =>
        Object.fromEntries(columnGroups.map(g => [g.label, true]))
    );

    // Rows with edits that haven't been written yet; they're saved when the cell loses focus.
    const dirtyRows = useRef(new Set());
    const localDataRef = useRef(localData);
    useEffect(() => { localDataRef.current = localData; }, [localData]);

    // The table has two sticky header rows; the second must stick below the first.
    const firstHeaderRowRef = useRef(null);
    const [headerOffset, setHeaderOffset] = useState(37);

    const { showNoPermission } = usePermissionSnackbar();

    const names = useMemo(() => Object.keys(localData), [localData]);
    const sortedNames = useMemo(() => {
        const directionMultiplier = sortConfig.direction === "asc" ? 1 : -1;

        return [...names].sort((firstName, secondName) => {
            if (sortConfig.key === "Average Damage") {
                const firstDamage = getNumber(localData[firstName]?.["Average Damage"]);
                const secondDamage = getNumber(localData[secondName]?.["Average Damage"]);
                const damageCompare = firstDamage - secondDamage;
                if (damageCompare !== 0) return damageCompare * directionMultiplier;
            }

            const firstDisplayName = String(localData[firstName]?.tempName || firstName);
            const secondDisplayName = String(localData[secondName]?.tempName || secondName);
            const nameCompare = firstDisplayName.localeCompare(secondDisplayName, undefined, { sensitivity: "base" });
            return sortConfig.key === "name" ? nameCompare * directionMultiplier : nameCompare;
        });
    }, [localData, names, sortConfig]);

    const visibleNames = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return sortedNames;
        return sortedNames.filter((name) => name.toLowerCase().includes(query));
    }, [search, sortedNames]);

    // Shared stat output calculation: final damage and average damage.
    const calculateAll = useCallback((player, currentWeights) => {
        return calculateStatOutputs(player, currentWeights);
    }, []);

    const handleCopyTable = () => {
        const tsvContent = buildCopyableTable(sortedNames, localData, desiredKeys);
        navigator.clipboard.writeText(tsvContent)
            .then(() => setCopySnackbarOpen(true))
            .catch((err) => {
                console.error("Failed to copy:", err);
                setSettingsError("Could not copy the table. Your browser blocked clipboard access.");
            });
    };

    const handleSort = (key) => {
        setSortConfig((prev) => {
            if (prev.key === key) {
                return { ...prev, direction: prev.direction === "asc" ? "desc" : "asc" };
            }

            return {
                key,
                direction: key === "Average Damage" ? "desc" : "asc",
            };
        });
    };

    const commitPlayer = useCallback(async (name, dataOverride) => {
        if (!isAdmin) return false;
        const data = dataOverride ?? localDataRef.current[name];
        if (!data) return false;
        dirtyRows.current.delete(name);
        return onUpdate(name, stripTransient(data));
    }, [isAdmin, onUpdate]);

    // Save rows still being edited if the user navigates away before blurring the cell.
    const commitPlayerRef = useRef(commitPlayer);
    useEffect(() => { commitPlayerRef.current = commitPlayer; }, [commitPlayer]);
    useEffect(() => {
        const pending = dirtyRows.current;
        return () => {
            Array.from(pending).forEach((name) => commitPlayerRef.current(name));
        };
    }, []);

    const commitIfDirty = (name) => {
        if (dirtyRows.current.has(name)) commitPlayer(name);
    };

    // Updates the row and its derived damage immediately. Text cells are saved on
    // blur; pass { save: true } for controls that commit at once (selects, multiplier).
    const handleEdit = useCallback((name, field, value, { save = false } = {}) => {
        if (!isAdmin) return showNoPermission();
        const current = localDataRef.current[name];
        const updatedPlayer = { ...current, Multiplier: getPlayerMultiplier(current), [field]: value };

        const calculated = calculateAll(updatedPlayer, statWeights);

        const updatedData = {
            ...updatedPlayer,
            ...calculated
        };

        localDataRef.current = { ...localDataRef.current, [name]: updatedData };
        setLocalData(prev => ({
            ...prev,
            [name]: updatedData
        }));

        if (save) {
            commitPlayer(name, updatedData);
        } else {
            dirtyRows.current.add(name);
        }
    }, [isAdmin, calculateAll, commitPlayer, showNoPermission, statWeights]);

    const handleMultiplierCommit = (name, rawValue) => {
        setMultiplierDrafts(prev => {
            const next = { ...prev };
            delete next[name];
            return next;
        });
        const value = rawValue.trim() === "" ? 1 : Number(rawValue);
        if (!Number.isFinite(value) || value < 0) {
            setMultiplierError("Multiplier must be a number of 0 or greater.");
            return;
        }
        if (value !== getPlayerMultiplier(localData[name])) handleEdit(name, "Multiplier", value, { save: true });
    };

    const handleThresholdChange = (index, field, value) => {
        if (!isAdmin) return showNoPermission();

        const newThresholds = [...thresholds];
        newThresholds[index] = {
            ...newThresholds[index],
            [field]: field === "limit" ? parseFloat(value) || 0 : value
        };

        setThresholds(newThresholds); // Saved when the dialog's Done button is pressed.
    };

    const handleAddThreshold = () => {
        if (!isAdmin) return showNoPermission();
        const highest = thresholds.reduce((max, t) => Math.max(max, Number(t.limit) || 0), 0);
        setThresholds((prev) => [...prev, { limit: highest, color: "#e0e0e0" }]);
    };

    const handleRemoveThreshold = (index) => {
        if (!isAdmin) return showNoPermission();
        setThresholds((prev) => prev.filter((_, i) => i !== index));
    };

    const openSettings = () => {
        settingsSnapshot.current = { weights: statWeights, thresholds };
        setSettingsOpen(true);
    };

    // Closing without Done (Cancel, Esc, backdrop) discards the unsaved edits so
    // the screen never shows weights or thresholds that weren't saved.
    const handleCancelSettings = () => {
        if (settingsSaving) return;
        if (settingsSnapshot.current) {
            setStatWeights(settingsSnapshot.current.weights);
            setThresholds(settingsSnapshot.current.thresholds);
        }
        settingsSnapshot.current = null;
        setSettingsOpen(false);
    };

    const handleCloseSettings = async () => {
        if (!isAdmin) {
            setSettingsOpen(false);
            return;
        }
        setSettingsError("");
        setSettingsSaving(true);

        try {
            // A. Save the new weights to Firestore
            await setDoc(doc(db, "settings", "statWeights"), {
                weights: normalizeStatWeights(statWeights)
            });

            // B. Save the thresholds just in case they were changed
            await setDoc(doc(db, "settings", "thresholds"), { thresholds });

            // C. Recalculate all players with the final math and batch update the database
            const promises = Object.entries(localDataRef.current).map(([name, playerData]) => {
                const calculated = calculateAll(playerData, statWeights);
                const fullUpdatedPlayer = {
                    ...stripTransient(playerData),
                    Multiplier: getPlayerMultiplier(playerData),
                    ...calculated
                };
                dirtyRows.current.delete(name);

                // Uses the onUpdate prop to push to Firebase
                return onUpdate(name, fullUpdatedPlayer);
            });

            const results = await Promise.all(promises);
            if (results.some(result => result === false)) {
                throw new Error("Some player records could not be saved.");
            }
            if (process.env.NODE_ENV === "development") {
                console.log("All settings and player stats updated perfectly!");
            }

        } catch (error) {
            console.error("Error saving settings:", error);
            setSettingsError("Settings or recalculated player stats could not be saved. Please try again.");
        } finally {
            settingsSnapshot.current = null;
            setSettingsSaving(false);
            setSettingsOpen(false);
        }
    };

    const handleWeightChange = (key, value) => {
        if (!isAdmin) return showNoPermission();
        const numVal = value === "" ? "" : parseFloat(value);
        const nextValue = Number.isFinite(numVal) ? numVal : "";
        // Saved together with the recalculation when Done is pressed.
        setStatWeights(prev => normalizeStatWeights({ ...prev, [key]: nextValue }));
    };

    useEffect(() => {
        const fetchSettings = async () => {
            setIsLoading(true);
            try {
                const thresholdRef = doc(db, "settings", "thresholds");
                const snapshot = await getDoc(thresholdRef);
                if (snapshot.exists() && snapshot.data().thresholds) setThresholds(normalizeThresholds(snapshot.data().thresholds));

                const optionsRef = doc(db, "settings", "atlantis_damage");
                const optionsSnap = await getDoc(optionsRef);
                if (optionsSnap.exists()) {
                    const optionsArr = Object.entries(optionsSnap.data()).sort((a, b) => Number(a[1]) - Number(b[1]));
                    setArcherOptions(optionsArr);
                    setCavalryOptions(optionsArr);
                    setSiegeOptions(optionsArr);
                }
            } catch (error) {
                console.error("Failed to load settings:", error);
                setSettingsError("Thresholds and Atlantis options could not be loaded. Colors and Atlantis menus may be empty.");
            }
            finally { setIsLoading(false); }
        };
        fetchSettings();
    }, []);

    useEffect(() => {
        setLocalData((prev) => {
            const updated = {};
            Object.entries(tableData).forEach(([name, data]) => {
                const previous = prev[name];
                if (previous && dirtyRows.current.has(name)) {
                    // Keep unsaved edits in rows that are still being typed into.
                    updated[name] = { ...previous, ...calculateAll(previous, statWeights) };
                    return;
                }
                updated[name] = { ...data, Multiplier: getPlayerMultiplier(data), ...calculateAll(data, statWeights) };
                // Keep an in-progress rename visible when another row saves.
                if (previous?.tempName !== undefined) updated[name].tempName = previous.tempName;
            });
            return updated;
        });
    }, [tableData, calculateAll, statWeights]);

    const visibleGroupKey = columnGroups.map((g) => (expandedGroups[g.label] ? g.label : "")).join("|");
    useLayoutEffect(() => {
        if (firstHeaderRowRef.current) {
            const height = firstHeaderRowRef.current.getBoundingClientRect().height;
            if (height > 0) setHeaderOffset((current) => (Math.abs(height - current) > 0.5 ? height : current));
        }
    }, [visibleGroupKey, isLoading, names.length]);

    const handleGroupToggle = (label) => {
        setExpandedGroups(prev => ({ ...prev, [label]: !prev[label] }));
    };

    const resetTempName = (name) => {
        setLocalData((prev) => {
            if (!prev[name] || prev[name].tempName === undefined) return prev;
            const row = { ...prev[name] };
            delete row.tempName;
            return { ...prev, [name]: row };
        });
    };

    const handleNameBlur = (name, rawValue) => {
        const newName = cleanPlayerName(rawValue);
        if (!newName || newName === name) {
            resetTempName(name);
            return;
        }
        if (!isAdmin) {
            resetTempName(name);
            showNoPermission();
            return;
        }
        setRenamePrompt({ oldName: name, newName, error: "" });
    };

    const renameError = useMemo(() => {
        if (!renamePrompt) return "";
        const validation = getPlayerNameError(renamePrompt.newName);
        if (validation) return validation;
        const clash = Object.keys(localData).find(
            (existing) => existing !== renamePrompt.oldName && existing.toLowerCase() === renamePrompt.newName.toLowerCase()
        );
        return clash ? `A player named "${clash}" already exists. Renaming would overwrite their record.` : "";
    }, [localData, renamePrompt]);

    const cancelRename = () => {
        if (renamePrompt) resetTempName(renamePrompt.oldName);
        setRenamePrompt(null);
    };

    const confirmRename = async () => {
        const { oldName, newName } = renamePrompt;
        if (renameError) return;
        setRenameBusy(true);
        try {
            const oldRef = doc(db, "stats", oldName);
            const snap = await getDoc(oldRef);
            if (!snap.exists()) throw new Error(`${oldName} was not found in the database.`);
            const savedData = stripTransient(snap.data());
            await setDoc(doc(db, "stats", newName), savedData);
            await deleteDoc(oldRef);
            dirtyRows.current.delete(oldName);
            const latest = stripTransient(localDataRef.current[oldName] || savedData);
            setLocalData(prev => {
                const updated = { ...prev, [newName]: latest };
                delete updated[oldName];
                return updated;
            });
            await onUpdate(newName, latest, oldName);
            setRenamePrompt(null);
        } catch (err) {
            console.error(err);
            setRenamePrompt((prev) => prev && { ...prev, error: `Rename failed: ${err.message || "unknown error"}` });
        } finally {
            setRenameBusy(false);
        }
    };

    const confirmDelete = async () => {
        if (!deletePrompt) return;
        setDeleteBusy(true);
        try {
            const result = await onDelete(deletePrompt);
            if (result === false) setSettingsError(`Could not delete ${deletePrompt}. Please try again.`);
        } finally {
            setDeleteBusy(false);
            setDeletePrompt(null);
        }
    };

    if (!names.length) return null;
    if (isLoading) return <Stack spacing={1}><Skeleton variant="rectangular" height={40} /><Skeleton variant="rectangular" height={40} /></Stack>;

    const headCellSx = { backgroundColor: '#f8fafc', zIndex: 3 };
    const formatDamage = (value) => Number(value || 0).toFixed(2);
    const damageCellSx = (value) => {
        const background = getColorByThreshold(value, thresholds);
        return {
            backgroundColor: background,
            color: background === "inherit" ? "text.primary" : getReadableTextColor(background),
            fontWeight: 'bold',
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
        };
    };

    return (
        <Suspense fallback={<Box p={4}>Loading...</Box>}>

            <Dialog open={settingsOpen} onClose={handleCancelSettings} maxWidth="md" fullWidth>
                <DialogTitle>Configuration & Settings</DialogTitle>
                <DialogContent dividers>

                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 2 }}>
                        <Typography variant="subtitle1" color="primary" sx={{ fontWeight: 'bold' }}>
                            Threshold Colors
                        </Typography>
                        <Button size="small" startIcon={<AddIcon />} onClick={handleAddThreshold} disabled={settingsSaving}>
                            Add threshold
                        </Button>
                    </Box>
                    {thresholds.length === 0 && (
                        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                            No thresholds yet. Add one to color damage cells and group players on the Formations page.
                        </Typography>
                    )}
                    <Grid container spacing={2} sx={{ mb: 4 }}>
                        {thresholds.map((thresh, idx) => (
                            <Grid size={{ xs: 12, sm: 6, md: 4 }} key={idx}>
                                <Stack direction="row" spacing={1} alignItems="center">
                                    <TextField label={`Limit ${idx + 1}`} value={thresh.limit} onChange={(e) => handleThresholdChange(idx, "limit", e.target.value)} size="small" type="number" fullWidth />
                                    <Box sx={{ width: 40, height: 40, flexShrink: 0, overflow: 'hidden', borderRadius: 1, border: '1px solid #ccc' }}>
                                        <input type="color" aria-label={`Color for threshold ${idx + 1}`} value={/^#[0-9a-f]{6}$/i.test(thresh.color || "") ? thresh.color : "#e0e0e0"} onChange={(e) => handleThresholdChange(idx, 'color', e.target.value)} style={{ width: '150%', height: '150%', border: 'none', cursor: 'pointer', margin: '-25%' }} />
                                    </Box>
                                    <IconButton size="small" aria-label={`Remove threshold ${idx + 1}`} onClick={() => handleRemoveThreshold(idx)} disabled={settingsSaving}>
                                        <RemoveCircleOutlineIcon fontSize="small" />
                                    </IconButton>
                                </Stack>
                            </Grid>
                        ))}
                    </Grid>

                    <Divider sx={{ mb: 3 }} />

                    <Typography variant="subtitle1" color="primary" sx={{ fontWeight: 'bold', mb: 2 }}>
                        Stat Ratios (Weights)
                    </Typography>
                    <Grid container spacing={3}>
                        {weightKeysOrder.map((key) => {
                            // Keep missing settings visibly blank until the admin saves a value.
                            const value = statWeights?.[key] ?? "";

                            return (
                                <Grid size={{ xs: 6, sm: 4, md: 3 }} key={key}>
                                    <TextField
                                        label={key.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase())}
                                        value={value}
                                        onChange={(e) => handleWeightChange(key, e.target.value)}
                                        size="small"
                                        type="number"
                                        inputProps={{ step: "0.1" }}
                                        fullWidth
                                    />
                                </Grid>
                            );
                        })}
                    </Grid>
                    <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 2 }}>
                        Changes are saved and every player is recalculated when you press Done. Cancel discards them.
                    </Typography>

                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCancelSettings} disabled={settingsSaving}>Cancel</Button>
                    <Button
                        onClick={handleCloseSettings}
                        variant="contained"
                        disabled={settingsSaving}
                        startIcon={settingsSaving ? <CircularProgress size={16} color="inherit" /> : null}
                    >
                        Done
                    </Button>
                </DialogActions>
            </Dialog>

            <Paper elevation={0} sx={{ p: { xs: 1.5, md: 2 }, mb: 2, border: '1px solid rgba(15,23,42,0.08)', borderRadius: 2, boxShadow: "0 18px 45px rgba(15,23,42,0.06)" }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'stretch', md: 'center' }, gap: 1.5, flexDirection: { xs: 'column', md: 'row' }, mb: 1.5 }}>
                    <Box>
                        <Typography variant="h6" component="h2" sx={{ fontWeight: 900, color: "text.primary" }}>
                            Player Stats
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            {names.length} player{names.length === 1 ? "" : "s"} · click a value to edit
                        </Typography>
                    </Box>
                    <Box sx={{ display: "flex", gap: 0.5, alignItems: "center", width: { xs: "100%", md: "auto" } }}>
                        <TextField
                            size="small"
                            placeholder="Search players"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            inputProps={{ "aria-label": "Search players" }}
                            InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
                            sx={{ flex: { xs: 1, md: "0 0 220px" } }}
                        />
                        <Tooltip title="Copy to Clipboard">
                            <IconButton color="secondary" onClick={handleCopyTable}>
                                <ContentCopyIcon />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Configuration Settings">
                            <IconButton color="primary" onClick={openSettings}>
                                <SettingsIcon />
                            </IconButton>
                        </Tooltip>
                    </Box>
                </Box>

                <TableContainer sx={{ width: "100%", overflow: "auto", maxHeight: '75vh', borderRadius: 1, border: '1px solid rgba(15,23,42,0.08)' }}>
                    <Table size="small" stickyHeader sx={{ minWidth: 900, "& tbody td": { py: 0.5 }, "& thead th": { py: 1 } }}>
                        <TableHead>
                            <TableRow ref={firstHeaderRowRef}>
                                <TableCell sx={{ position: 'sticky', left: 0, top: 0, zIndex: 5, backgroundColor: '#f8fafc', borderRight: '1px solid rgba(15,23,42,0.12)', minWidth: NAME_COLUMN_WIDTH }} rowSpan={2}>
                                    <TableSortLabel
                                        active={sortConfig.key === "name"}
                                        direction={sortConfig.key === "name" ? sortConfig.direction : "asc"}
                                        onClick={() => handleSort("name")}
                                    >
                                        <Typography variant="caption" sx={{ fontWeight: 700 }}>Name</Typography>
                                    </TableSortLabel>
                                </TableCell>
                                {columnGroups.map(group => (
                                    <TableCell
                                        key={group.label}
                                        align="center"
                                        colSpan={expandedGroups[group.label] ? group.keys.length : 1}
                                        sx={{ ...headCellSx, cursor: "pointer", userSelect: "none", borderRight: "1px solid rgba(15,23,42,0.08)" }}
                                        onClick={() => handleGroupToggle(group.label)}
                                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleGroupToggle(group.label); } }}
                                        tabIndex={0}
                                        aria-expanded={expandedGroups[group.label]}
                                    >
                                        <Box display="flex" alignItems="center" justifyContent="center">
                                            {expandedGroups[group.label] ? <ArrowDropDownIcon fontSize="small" /> : <ArrowRightIcon fontSize="small" />}
                                            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{group.label}</Typography>
                                        </Box>
                                    </TableCell>
                                ))}
                                {extraColumns.map(col => (
                                    <TableCell key={col.key} rowSpan={2} align="center" sx={{ ...headCellSx, minWidth: 80, lineHeight: 1.2 }}>
                                        {SORTABLE_COLUMNS.has(col.key) ? (
                                            <TableSortLabel
                                                active={sortConfig.key === col.key}
                                                direction={sortConfig.key === col.key ? sortConfig.direction : "desc"}
                                                onClick={() => handleSort(col.key)}
                                            >
                                                <Typography variant="caption" sx={{ fontWeight: 600 }}>{col.label}</Typography>
                                            </TableSortLabel>
                                        ) : (
                                            <Typography variant="caption" sx={{ fontWeight: 600 }}>{col.label}</Typography>
                                        )}
                                    </TableCell>
                                ))}
                            </TableRow>
                            <TableRow>
                                {columnGroups.map(group =>
                                    expandedGroups[group.label]
                                        ? group.keys.map(key => <TableCell key={`${group.label}-${key}`} align="center" sx={{ top: headerOffset, zIndex: 3, backgroundColor: '#fff', borderRight: "1px solid rgba(15,23,42,0.04)" }}><Typography variant="caption" color="textSecondary" sx={{ whiteSpace: "nowrap" }}>{key.replace(group.label + " ", "")}</Typography></TableCell>)
                                        : <TableCell key={`${group.label}-collapsed`} sx={{ top: headerOffset, zIndex: 3, backgroundColor: '#fff', borderRight: "1px solid rgba(15,23,42,0.04)" }} />
                                )}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {visibleNames.length === 0 && (
                                <TableRow>
                                    <TableCell colSpan={100} align="center" sx={{ py: 3, color: "text.secondary" }}>
                                        No players match "{search}".
                                    </TableCell>
                                </TableRow>
                            )}
                            {visibleNames.map((name) => {
                                const rowData = localData[name];
                                const archerVal = getNumber(rowData["Final Archer Damage"]);
                                const cavalryVal = getNumber(rowData["Final Cavalry Damage"]);
                                const siegeVal = getNumber(rowData["Final Siege Damage"]);
                                const avgDamage = getNumber(rowData["Average Damage"]);

                                return (
                                    <TableRow key={name} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                                        <TableCell align="left" sx={{ position: 'sticky', left: 0, backgroundColor: '#fff', zIndex: 2, borderRight: '1px solid rgba(15,23,42,0.12)', minWidth: NAME_COLUMN_WIDTH }}>
                                            <CleanInput
                                                value={rowData?.tempName ?? name}
                                                onChange={(e) => setLocalData((prev) => ({ ...prev, [name]: { ...prev[name], tempName: e.target.value } }))}
                                                onBlur={(e) => handleNameBlur(name, e.target.value)}
                                                onKeyDown={(e) => { if (e.key === "Escape") { resetTempName(name); e.currentTarget.querySelector("input")?.blur(); } }}
                                                inputProps={{ "aria-label": `Name for ${name}`, title: rowData?.tempName ?? name }}
                                                width={`${NAME_COLUMN_WIDTH - 16}px`}
                                                align="left"
                                                bold
                                            />
                                        </TableCell>

                                        {columnGroups.map(group =>
                                            expandedGroups[group.label]
                                                ? group.keys.map(key => (
                                                    <TableCell key={`${name}-${key}`} align="center" sx={{ p: 0.5 }}>
                                                        <CleanInput
                                                            value={removePercentage(rowData[key]) || ""}
                                                            onChange={(e) => handleEdit(name, key, e.target.value)}
                                                            onBlur={() => commitIfDirty(name)}
                                                            inputProps={{ "aria-label": `${key} for ${name}`, inputMode: "decimal" }}
                                                            error={getNumber(rowData[key]) === 0}
                                                        />
                                                    </TableCell>
                                                ))
                                                : <TableCell key={`${name}-${group.label}-collapsed`} sx={{ p: 0 }} />
                                        )}

                                        <TableCell align="center">
                                            <CleanInput
                                                value={rowData["Lethal Hit Rate"] || ""}
                                                onChange={(e) => handleEdit(name, "Lethal Hit Rate", e.target.value)}
                                                onBlur={() => commitIfDirty(name)}
                                                inputProps={{ "aria-label": `Lethal Hit Rate for ${name}`, inputMode: "decimal" }}
                                            />
                                        </TableCell>

                                        <TableCell align="center">
                                            <CleanInput
                                                type="number"
                                                value={multiplierDrafts[name] ?? String(getPlayerMultiplier(rowData))}
                                                onChange={(e) => setMultiplierDrafts(prev => ({ ...prev, [name]: e.target.value }))}
                                                onBlur={(e) => handleMultiplierCommit(name, e.target.value)}
                                                inputProps={{ min: 0, step: "any", "aria-label": `Multiplier for ${name}` }}
                                                width="64px"
                                            />
                                        </TableCell>

                                        <TableCell align="center">
                                            <Box component="select" aria-label={`Archer Atlantis for ${name}`} value={String(rowData["Archer Atlantis"] || "0")} onChange={(e) => handleEdit(name, "Archer Atlantis", e.target.value, { save: true })} sx={cellSelectSx}>
                                                {archerOptions.map(([label, value]) => <option key={label} value={String(value)}>{label}</option>)}
                                            </Box>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Box component="select" aria-label={`Cavalry Atlantis for ${name}`} value={String(rowData["Cavalry Atlantis"] || "0")} onChange={(e) => handleEdit(name, "Cavalry Atlantis", e.target.value, { save: true })} sx={cellSelectSx}>
                                                {cavalryOptions.map(([label, value]) => <option key={label} value={String(value)}>{label}</option>)}
                                            </Box>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Box component="select" aria-label={`Siege Atlantis for ${name}`} value={String(rowData["Siege Atlantis"] || "0")} onChange={(e) => handleEdit(name, "Siege Atlantis", e.target.value, { save: true })} sx={cellSelectSx}>
                                                {siegeOptions.map(([label, value]) => <option key={label} value={String(value)}>{label}</option>)}
                                            </Box>
                                        </TableCell>

                                        <TableCell align="center" sx={damageCellSx(archerVal)}>{formatDamage(archerVal)}</TableCell>
                                        <TableCell align="center" sx={damageCellSx(cavalryVal)}>{formatDamage(cavalryVal)}</TableCell>
                                        <TableCell align="center" sx={damageCellSx(siegeVal)}>{formatDamage(siegeVal)}</TableCell>
                                        <TableCell align="center" sx={damageCellSx(avgDamage)}>{formatDamage(avgDamage)}</TableCell>

                                        <TableCell align="center">
                                            <IconButton color="error" size="small" title="Delete player" aria-label={`Delete ${name}`} onClick={() => (isAdmin ? setDeletePrompt(name) : showNoPermission())} sx={{ minWidth: 30, minHeight: 30, p: 0.5 }}>
                                                <DeleteIcon fontSize="small" />
                                            </IconButton>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </TableContainer>
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, flexWrap: "wrap", mt: 1 }}>
                    <Typography variant="caption" color="text.secondary">
                        Click a group header to collapse or expand it. Red outline = 0; a 0 troop stat sets that damage to 0.
                    </Typography>
                    {thresholds.length > 0 && (
                        <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap", alignItems: "center" }} aria-label="Damage color legend">
                            {[...thresholds].sort((a, b) => a.limit - b.limit).map((t, idx) => {
                                const chipColor = getRenderableThresholdColor(t.color);
                                return (
                                    <Box
                                        key={`${t.color}-${idx}`}
                                        component="span"
                                        title={`Damage of ${t.limit} or more`}
                                        sx={{ px: 0.75, borderRadius: 1, fontSize: "0.68rem", fontWeight: 700, lineHeight: "18px", backgroundColor: chipColor, color: getReadableTextColor(chipColor) }}
                                    >
                                        {t.limit}+
                                    </Box>
                                );
                            })}
                        </Box>
                    )}
                </Box>
            </Paper>

            <Accordion
                disableGutters
                elevation={0}
                slotProps={{ transition: { unmountOnExit: true } }}
                sx={{ mb: 4, borderRadius: 2, overflow: "hidden", border: "1px solid rgba(15,23,42,0.08)", "&:before": { display: "none" } }}
            >
                <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: { xs: 1.5, md: 2 } }}>
                    <Box>
                        <Typography variant="h6" component="h2" sx={{ fontWeight: 900 }}>Damage distribution</Typography>
                        <Typography variant="body2" color="text.secondary">Histogram and 8-part threshold guide for Average Damage.</Typography>
                    </Box>
                </AccordionSummary>
                <AccordionDetails sx={{ p: { xs: 1, md: 2 }, pt: 0 }}>
                    <DamageCharts data={localData} thresholds={thresholds} />
                </AccordionDetails>
            </Accordion>

            {/* Rename Dialog */}
            {renamePrompt && (
                <Dialog open onClose={renameBusy ? undefined : cancelRename}>
                    <DialogTitle>Confirm Rename</DialogTitle>
                    <DialogContent>
                        <DialogContentText>
                            Rename <b>{renamePrompt.oldName}</b> to <b>{renamePrompt.newName}</b>?
                        </DialogContentText>
                        {(renameError || renamePrompt.error) && (
                            <MuiAlert severity="error" sx={{ mt: 2 }}>{renameError || renamePrompt.error}</MuiAlert>
                        )}
                    </DialogContent>
                    <DialogActions>
                        <Button onClick={cancelRename} disabled={renameBusy}>Cancel</Button>
                        <Button variant="contained" onClick={confirmRename} disabled={renameBusy || Boolean(renameError)}>
                            {renameBusy ? "Renaming..." : "Confirm"}
                        </Button>
                    </DialogActions>
                </Dialog>
            )}

            {/* Delete Dialog */}
            <Dialog open={Boolean(deletePrompt)} onClose={deleteBusy ? undefined : () => setDeletePrompt(null)}>
                <DialogTitle>Delete player?</DialogTitle>
                <DialogContent>
                    <DialogContentText>
                        This permanently deletes the saved stats for <b>{deletePrompt}</b>. This can't be undone.
                    </DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setDeletePrompt(null)} disabled={deleteBusy}>Cancel</Button>
                    <Button color="error" variant="contained" onClick={confirmDelete} disabled={deleteBusy}>
                        {deleteBusy ? "Deleting..." : "Delete"}
                    </Button>
                </DialogActions>
            </Dialog>

            <Snackbar open={copySnackbarOpen} autoHideDuration={2000} onClose={() => setCopySnackbarOpen(false)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
                <MuiAlert severity="success" variant="filled" onClose={() => setCopySnackbarOpen(false)}>Table copied!</MuiAlert>
            </Snackbar>
            <Snackbar open={Boolean(multiplierError)} autoHideDuration={4000} onClose={() => setMultiplierError("")} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
                <MuiAlert severity="error" variant="filled" onClose={() => setMultiplierError("")}>{multiplierError}</MuiAlert>
            </Snackbar>
            <Snackbar open={Boolean(settingsError)} autoHideDuration={6000} onClose={() => setSettingsError("")} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
                <MuiAlert severity="error" variant="filled" onClose={() => setSettingsError("")}>{settingsError}</MuiAlert>
            </Snackbar>
        </Suspense>
    );
}
