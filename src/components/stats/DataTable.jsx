import React, { useState, useEffect, useMemo, useCallback, Suspense } from "react";
import { doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore';
import Snackbar from "@mui/material/Snackbar";
import MuiAlert from "@mui/material/Alert";
import {
    Box, Typography, Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, Paper, IconButton, TextField, Stack, Grid, Select, useMediaQuery, Dialog, DialogTitle, DialogContent, DialogActions, Button, Skeleton, Tooltip, Divider, TableSortLabel
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import ArrowRightIcon from "@mui/icons-material/ArrowRight";
import SettingsIcon from '@mui/icons-material/Settings';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import { useTheme } from "@mui/material/styles";
import { getNumber, buildCopyableTable, removePercentage } from "../../utils/calcs";
import { db } from '../../utils/firebase';
import { usePermissionSnackbar } from "../Permissions";
import { getColorByThreshold, normalizeThresholds } from "../../utils/colorUtils";
import { calculateStatOutputs, getPlayerMultiplier } from "../../utils/statCalculations";
import { STAT_WEIGHT_KEYS, normalizeStatWeights } from "../../utils/appConstants";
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

const CleanInput = ({ value, onChange, width = '75px' }) => (
    <TextField
        value={value}
        onChange={onChange}
        variant="standard"
        size="small"
        InputProps={{
            disableUnderline: true,
            sx: {
                fontSize: '0.875rem',
                textAlign: 'center',
                '&:hover': { backgroundColor: 'rgba(0,0,0,0.04)', borderRadius: 1 },
                '&.Mui-focused': { backgroundColor: 'rgba(0,0,0,0.08)', borderRadius: 1 }
            }
        }}
        sx={{ width, input: { textAlign: 'center', padding: '4px' } }}
    />
);

export default function DataTable({ tableData = {}, desiredKeys = [], onDelete, onUpdate, isAdmin, statWeights = {}, setStatWeights }) {

    const [localData, setLocalData] = useState({});
    const [thresholds, setThresholds] = useState([]);

    const [renamePrompt, setRenamePrompt] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [archerOptions, setArcherOptions] = useState([]);
    const [cavalryOptions, setCavalryOptions] = useState([]);
    const [siegeOptions, setSiegeOptions] = useState([]);
    const [copySnackbarOpen, setCopySnackbarOpen] = useState(false);
    const [multiplierDrafts, setMultiplierDrafts] = useState({});
    const [multiplierError, setMultiplierError] = useState("");
    const [settingsError, setSettingsError] = useState("");
    const [sortConfig, setSortConfig] = useState({ key: "name", direction: "asc" });

    const [settingsOpen, setSettingsOpen] = useState(false);

    const [expandedGroups, setExpandedGroups] = useState(() =>
        Object.fromEntries(columnGroups.map(g => [g.label, true]))
    );

    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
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

    // Shared stat output calculation: final damage and average damage.
    const calculateAll = useCallback((player, currentWeights) => {
        return calculateStatOutputs(player, currentWeights);
    }, []);

    const handleCopyTable = () => {
        const tsvContent = buildCopyableTable(sortedNames, localData, desiredKeys);
        navigator.clipboard.writeText(tsvContent)
            .then(() => setCopySnackbarOpen(true))
            .catch((err) => console.error("Failed to copy:", err));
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

    const handleEdit = useCallback((name, field, value) => {
        if (!isAdmin) return showNoPermission();
        const updatedPlayer = { ...localData[name], Multiplier: getPlayerMultiplier(localData[name]), [field]: value };

        // `calculateAll` now returns the calculated Average Damage too!
        const calculated = calculateAll(updatedPlayer, statWeights);

        const updatedData = {
            ...updatedPlayer,
            ...calculated
        };

        setLocalData(prev => ({
            ...prev,
            [name]: updatedData
        }));
        onUpdate(name, updatedData);
    }, [isAdmin, localData, calculateAll, onUpdate, showNoPermission, statWeights]);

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
        if (value !== getPlayerMultiplier(localData[name])) handleEdit(name, "Multiplier", value);
    };

    const handleThresholdChange = (index, field, value) => {
        if (!isAdmin) return showNoPermission();

        const newThresholds = [...thresholds];
        newThresholds[index] = {
            ...newThresholds[index],
            [field]: field === "limit" ? parseFloat(value) || 0 : value
        };

        setThresholds(newThresholds); // Only updates the UI!
    };

    const handleCloseSettings = async () => {
        setSettingsOpen(false); // Close the modal
        if (!isAdmin) return;
        setSettingsError("");

        try {
            // A. Save the new weights to Firestore
            await setDoc(doc(db, "settings", "statWeights"), {
                weights: normalizeStatWeights(statWeights)
            });

            // B. Save the thresholds just in case they were changed
            await setDoc(doc(db, "settings", "thresholds"), { thresholds });

            // C. Recalculate all players with the final math and batch update the database
            const promises = Object.entries(localData).map(([name, playerData]) => {
                const calculated = calculateAll(playerData, statWeights);
                const fullUpdatedPlayer = {
                    ...playerData,
                    Multiplier: getPlayerMultiplier(playerData),
                    ...calculated
                };

                // Uses the onUpdate prop to push to Firebase
                return onUpdate(name, fullUpdatedPlayer);
            });

            // Wait for all 30 players to finish saving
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
        }
    };

    const handleWeightChange = (key, value) => {
        if (!isAdmin) return showNoPermission();
        const numVal = value === "" ? "" : parseFloat(value);
        const nextValue = Number.isFinite(numVal) ? numVal : "";
        setStatWeights(prev => {
            const nextWeights = normalizeStatWeights({ ...prev, [key]: nextValue });
            setDoc(doc(db, "settings", "statWeights"), { weights: nextWeights })
                .catch((error) => {
                    console.error("Error saving stat weight:", error);
                    setSettingsError("Stat weights could not be saved. Please try again.");
                });
            return nextWeights;
        });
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
            } catch (error) { console.error("Failed to load settings:", error); }
            finally { setIsLoading(false); }
        };
        fetchSettings();
    }, []); // Removed setStatWeights from dependency array

    useEffect(() => {
        const updated = {};
        Object.entries(tableData).forEach(([name, data]) => {
            updated[name] = { ...data, Multiplier: getPlayerMultiplier(data), ...calculateAll(data, statWeights) };
        });
        setLocalData(updated);
    }, [tableData, calculateAll, statWeights]);

    const handleGroupToggle = (label) => {
        setExpandedGroups(prev => ({ ...prev, [label]: !prev[label] }));
    };

    if (!names.length) return null;
    if (isLoading) return <Stack spacing={1}><Skeleton variant="rectangular" height={40} /><Skeleton variant="rectangular" height={40} /></Stack>;

    return (
        <Suspense fallback={<Box p={4}>Loading...</Box>}>

            <Dialog open={settingsOpen} onClose={() => setSettingsOpen(false)} maxWidth="md" fullWidth>
                <DialogTitle>Configuration & Settings</DialogTitle>
                <DialogContent dividers>

                    <Typography variant="subtitle1" color="primary" sx={{ fontWeight: 'bold', mb: 2 }}>
                        Threshold Colors
                    </Typography>
                    <Grid container spacing={2} sx={{ mb: 4 }}>
                        {thresholds.map((thresh, idx) => (
                            <Grid size={{ xs: 12, sm: 4, md: 3 }} key={idx}>
                                <Stack direction="row" spacing={1} alignItems="center">
                                    <TextField label={`Limit ${idx + 1}`} value={thresh.limit} onChange={(e) => handleThresholdChange(idx, "limit", e.target.value)} size="small" type="number" fullWidth />
                                    <Box sx={{ width: 40, height: 40, overflow: 'hidden', borderRadius: 1, border: '1px solid #ccc' }}>
                                        <input type="color" value={thresh.color} onChange={(e) => handleThresholdChange(idx, 'color', e.target.value)} style={{ width: '150%', height: '150%', border: 'none', cursor: 'pointer', margin: '-25%' }} />
                                    </Box>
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

                </DialogContent>
                <DialogActions>
                    <Button onClick={handleCloseSettings} variant="contained">Done</Button>
                </DialogActions>
            </Dialog>

            <Paper elevation={0} sx={{ p: { xs: 1.5, md: 2 }, mb: 4, border: '1px solid rgba(15,23,42,0.08)', borderRadius: 2, boxShadow: "0 18px 45px rgba(15,23,42,0.06)" }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'flex-start', sm: 'center' }, gap: 1.5, flexDirection: { xs: 'column', sm: 'row' }, mb: 2 }}>
                    <Box>
                        <Typography variant="h5" sx={{ fontWeight: 900, color: "text.primary" }}>
                            Player Stats Database
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            Editable extraction output, derived damage scores, thresholds, and Atlantis values.
                        </Typography>
                    </Box>
                    <Box sx={{ display: "flex", gap: 0.5 }}>
                        <Tooltip title="Copy to Clipboard">
                            <IconButton color="secondary" onClick={handleCopyTable}>
                                <ContentCopyIcon />
                            </IconButton>
                        </Tooltip>
                        <Tooltip title="Configuration Settings">
                            <IconButton color="primary" onClick={() => setSettingsOpen(true)}>
                                <SettingsIcon />
                            </IconButton>
                        </Tooltip>
                    </Box>
                </Box>

                <TableContainer sx={{ minWidth: isMobile ? 700 : "100%", maxHeight: '75vh', borderRadius: 1, border: '1px solid rgba(15,23,42,0.08)' }}>
                    <Table size="small" stickyHeader>
                        <TableHead>
                            <TableRow>
                                <TableCell sx={{ position: 'sticky', left: 0, top: 0, zIndex: 1200, backgroundColor: '#f8fafc', borderRight: '1px solid rgba(15,23,42,0.12)' }} rowSpan={2}>
                                    <TableSortLabel
                                        active={sortConfig.key === "name"}
                                        direction={sortConfig.key === "name" ? sortConfig.direction : "asc"}
                                        onClick={() => handleSort("name")}
                                    >
                                        <Typography variant="caption" sx={{ fontWeight: 700 }}>Name</Typography>
                                    </TableSortLabel>
                                </TableCell>
                                {columnGroups.map(group => (
                                    <TableCell key={group.label} align="center" colSpan={expandedGroups[group.label] ? group.keys.length : 1} sx={{ backgroundColor: '#f8fafc', cursor: "pointer", userSelect: "none", borderRight: "1px solid rgba(15,23,42,0.08)" }} onClick={() => handleGroupToggle(group.label)}>
                                        <Box display="flex" alignItems="center" justifyContent="center">
                                            {expandedGroups[group.label] ? <ArrowDropDownIcon fontSize="small" /> : <ArrowRightIcon fontSize="small" />}
                                            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{group.label}</Typography>
                                        </Box>
                                    </TableCell>
                                ))}
                                {extraColumns.map(col => (
                                    <TableCell key={col.key} rowSpan={2} align="center" sx={{ backgroundColor: '#f8fafc', minWidth: 80, lineHeight: 1.2 }}>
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
                                        ? group.keys.map(key => <TableCell key={`${group.label}-${key}`} align="center" sx={{ backgroundColor: '#fff', borderRight: "1px solid rgba(15,23,42,0.04)" }}><Typography variant="caption" color="textSecondary">{key.replace(group.label + " ", "")}</Typography></TableCell>)
                                        : <TableCell key={`${group.label}-collapsed`} sx={{ backgroundColor: '#fff', borderRight: "1px solid rgba(15,23,42,0.04)" }} />
                                )}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {sortedNames.map((name) => {
                                const rowData = localData[name];
                                const archerVal = getNumber(rowData["Final Archer Damage"]);
                                const cavalryVal = getNumber(rowData["Final Cavalry Damage"]);
                                const siegeVal = getNumber(rowData["Final Siege Damage"]);
                                const avgDamage = getNumber(rowData["Average Damage"]);

                                return (
                                    <TableRow key={name} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                                        <TableCell align="left" sx={{ position: 'sticky', left: 0, backgroundColor: '#fff', zIndex: 1100, borderRight: '1px solid rgba(15,23,42,0.12)' }}>
                                            <CleanInput
                                                value={rowData?.tempName ?? name}
                                                onChange={(e) => setLocalData((prev) => ({ ...prev, [name]: { ...prev[name], tempName: e.target.value } }))}
                                                onBlur={(e) => {
                                                    const newName = e.target.value.trim();
                                                    if (newName && newName !== name) setRenamePrompt({ oldName: name, newName });
                                                }}
                                                width="110px"
                                            />
                                        </TableCell>

                                        {columnGroups.map(group =>
                                            expandedGroups[group.label]
                                                ? group.keys.map(key => (
                                                    <TableCell key={`${name}-${key}`} align="center" sx={{ p: 0.5 }}>
                                                        <CleanInput value={removePercentage(rowData[key]) || ""} onChange={(e) => handleEdit(name, key, e.target.value)} />
                                                    </TableCell>
                                                ))
                                                : <TableCell key={`${name}-${group.label}-collapsed`} sx={{ p: 0 }} />
                                        )}

                                        <TableCell align="center"><CleanInput value={rowData["Lethal Hit Rate"] || ""} onChange={(e) => handleEdit(name, "Lethal Hit Rate", e.target.value)} /></TableCell>

                                        <TableCell align="center">
                                            <TextField
                                                type="number"
                                                variant="standard"
                                                size="small"
                                                value={multiplierDrafts[name] ?? String(getPlayerMultiplier(rowData))}
                                                onChange={(e) => setMultiplierDrafts(prev => ({ ...prev, [name]: e.target.value }))}
                                                onBlur={(e) => handleMultiplierCommit(name, e.target.value)}
                                                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                                                inputProps={{ min: 0, step: "any", "aria-label": `Multiplier for ${name}` }}
                                                InputProps={{ disableUnderline: true }}
                                                sx={{ width: 72, input: { textAlign: "center", fontSize: "0.875rem", padding: "4px" } }}
                                            />
                                        </TableCell>

                                        <TableCell align="center">
                                            <Select native variant="standard" disableUnderline value={String(rowData["Archer Atlantis"] || "0")} onChange={(e) => handleEdit(name, "Archer Atlantis", e.target.value)} sx={{ fontSize: '0.875rem', width: '60px' }}>
                                                {archerOptions.map(([label, value]) => <option key={label} value={String(value)}>{label}</option>)}
                                            </Select>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Select native variant="standard" disableUnderline value={String(rowData["Cavalry Atlantis"] || "0")} onChange={(e) => handleEdit(name, "Cavalry Atlantis", e.target.value)} sx={{ fontSize: '0.875rem', width: '60px' }}>
                                                {cavalryOptions.map(([label, value]) => <option key={label} value={String(value)}>{label}</option>)}
                                            </Select>
                                        </TableCell>
                                        <TableCell align="center">
                                            <Select native variant="standard" disableUnderline value={String(rowData["Siege Atlantis"] || "0")} onChange={(e) => handleEdit(name, "Siege Atlantis", e.target.value)} sx={{ fontSize: '0.875rem', width: '60px' }}>
                                                {siegeOptions.map(([label, value]) => <option key={label} value={String(value)}>{label}</option>)}
                                            </Select>
                                        </TableCell>

                                        <TableCell align="center" sx={{ backgroundColor: getColorByThreshold(archerVal, thresholds), fontWeight: 'bold' }}>{archerVal}</TableCell>
                                        <TableCell align="center" sx={{ backgroundColor: getColorByThreshold(cavalryVal, thresholds), fontWeight: 'bold' }}>{cavalryVal}</TableCell>
                                        <TableCell align="center" sx={{ backgroundColor: getColorByThreshold(siegeVal, thresholds), fontWeight: 'bold' }}>{siegeVal}</TableCell>
                                        <TableCell align="center" sx={{ backgroundColor: getColorByThreshold(avgDamage, thresholds), fontWeight: 'bold' }}>{avgDamage.toFixed(2)}</TableCell>

                                        <TableCell align="center">
                                            <IconButton color="error" size="small" onClick={() => onDelete(name)}><DeleteIcon fontSize="small" /></IconButton>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </TableContainer>
            </Paper>

            <DamageCharts data={localData} thresholds={thresholds} />

            {/* Rename Dialog */}
            {renamePrompt && (
                <Dialog open onClose={() => setRenamePrompt(null)}>
                    <DialogTitle>Confirm Rename</DialogTitle>
                    <DialogContent>Rename <b>{renamePrompt.oldName}</b> to <b>{renamePrompt.newName}</b>?</DialogContent>
                    <DialogActions>
                        <Button onClick={() => setRenamePrompt(null)}>Cancel</Button>
                        <Button variant="contained" onClick={async () => {
                            const { oldName, newName } = renamePrompt;
                            try {
                                const oldRef = doc(db, "stats", oldName);
                                const snap = await getDoc(oldRef);
                                if (!snap.exists()) throw new Error("Not found");
                                await setDoc(doc(db, "stats", newName), snap.data());
                                await deleteDoc(oldRef);
                                setLocalData(prev => {
                                    const updated = { ...prev, [newName]: { ...prev[oldName], tempName: undefined } };
                                    delete updated[oldName];
                                    return updated;
                                });
                                onUpdate(newName, { ...localData[oldName], tempName: undefined }, oldName);
                                setRenamePrompt(null);
                            } catch (err) { console.error(err); setRenamePrompt(null); }
                        }}>Confirm</Button>
                    </DialogActions>
                </Dialog>
            )}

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
