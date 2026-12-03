import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { db } from "../../utils/firebase";
import { extractGameData, fileToBase64 } from "../../utils/googleVisions";
import { doc, setDoc, deleteDoc, getDocs, collection } from "firebase/firestore";
import {
  Box,
  TextField,
  Typography,
  Button,
  Select,
  FormControl,
  InputLabel,
  CircularProgress,
  Paper,
  Stack,
  Alert,
  Divider,
  Chip,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Autocomplete,
  IconButton,
  Skeleton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Tooltip,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import AddPhotoAlternateOutlinedIcon from "@mui/icons-material/AddPhotoAlternateOutlined";
import CloseIcon from "@mui/icons-material/Close";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import { usePermissionSnackbar } from "../Permissions";
import ReportResultTable from "./ReportResults";
import PageHeader from "../PageHeader";
import { AuthContext } from "../../utils/authContext";
import { updateTroopTypeKpt } from "../../utils/dbActions";
import { REPORT_LABELS, TROOP_ORDER } from "../../utils/appConstants";
import {
  calculateEntryKPT,
  calculateEntryLPT,
  calculateGroupKPT,
  calculateGroupLPT,
} from "../../utils/kptCalculations";
import {
  GEMINI_REPORT_VIDEO_PROMPT,
  parseManualGeminiReportImport,
} from "../../utils/manualGeminiReportImport";
import { cleanPlayerName, getPlayerNameError } from "../../utils/playerNames";

const templateKeys = TROOP_ORDER;
const labels = REPORT_LABELS;
const CUSTOM_PLAYER_VALUE = "__custom__";

const getFinalManualPlayerName = (row) =>
  (row.selectedPlayerName === CUSTOM_PLAYER_VALUE ? row.customPlayerName : row.selectedPlayerName).trim();

const INITIAL_STATUS = { severity: "info", text: "Choose a player, then add a battle report screenshot (or paste one with Ctrl+V)." };

export default function ReportPage() {
  const { isAdmin } = useContext(AuthContext);
  const [status, setStatus] = useState(INITIAL_STATUS);
  const [structuredResults, setStructuredResults] = useState([]);
  const [mainImageFile, setMainImageFile] = useState(null);
  const [mainImageUrl, setMainImageUrl] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [playerOptions, setPlayerOptions] = useState([]);
  const [manualGeminiText, setManualGeminiText] = useState("");
  const [manualImportRows, setManualImportRows] = useState([]);
  const [manualImportError, setManualImportError] = useState("");
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletePrompt, setDeletePrompt] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const mainImageUrlRef = useRef(null);
  const fileInputRef = useRef(null);
  const resultsRef = useRef(structuredResults);
  const dirtyPlayers = useRef(new Set());
  const { showNoPermission } = usePermissionSnackbar();

  useEffect(() => { resultsRef.current = structuredResults; }, [structuredResults]);

  const setMainImageFromFile = useCallback((file, nextStatus) => {
    if (mainImageUrlRef.current) {
      URL.revokeObjectURL(mainImageUrlRef.current);
    }
    const objectUrl = URL.createObjectURL(file);
    mainImageUrlRef.current = objectUrl;
    setMainImageUrl(objectUrl);
    setMainImageFile(file);

    if (nextStatus) {
      setStatus({ severity: "info", text: nextStatus });
    }
  }, []);

  const clearMainImage = () => {
    if (mainImageUrlRef.current) URL.revokeObjectURL(mainImageUrlRef.current);
    mainImageUrlRef.current = null;
    setMainImageUrl("");
    setMainImageFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  useEffect(() => {
    return () => {
      if (mainImageUrlRef.current) {
        URL.revokeObjectURL(mainImageUrlRef.current);
      }
    };
  }, []);

  const loadReports = useCallback(async () => {
    setInitialLoading(true);
    setLoadError("");
    try {
      const snapshot = await getDocs(collection(db, "reports"));
      const allResults = [];
      snapshot.forEach(docSnap => {
        const name = docSnap.id;
        const data = docSnap.data();
        templateKeys.forEach(key => {
          if (!data[key]) {
            data[key] = labels.reduce((acc, label) => {
              acc[label] = "0";
              return acc;
            }, {});
          }
        });
        allResults.push({ name, data });
      });
      setStructuredResults(prev => {
        const updated = prev.filter(p => !allResults.some(d => d.name === p.name));
        return [...allResults, ...updated];
      });
    } catch (error) {
      console.error("Failed to load reports:", error);
      setLoadError("Saved reports could not be loaded. Check your connection and try again.");
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  useEffect(() => {
    const fetchPlayerOptions = async () => {
      try {
        const snapshot = await getDocs(collection(db, "stats"));
        const names = snapshot.docs.map(doc => doc.id).sort((a, b) => a.localeCompare(b));
        setPlayerOptions(names);
      } catch (error) {
        console.error("Failed to load player names:", error);
        setStatus({ severity: "warning", text: "Player names could not be loaded. You can still type a name." });
      }
    };
    fetchPlayerOptions();
  }, []);

  useEffect(() => {
    const handlePaste = (event) => {
      const items = event.clipboardData?.items;
      if (!items) return;

      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            setMainImageFromFile(file, "Screenshot pasted from clipboard.");
            return;
          }
        }
      }
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [setMainImageFromFile]);

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setMainImageFromFile(file, "Screenshot selected.");
  };

  const finalPlayerName = cleanPlayerName(playerName);
  const playerNameError = finalPlayerName ? getPlayerNameError(finalPlayerName) : "";
  const hasExistingReport = structuredResults.some((player) => player.name === finalPlayerName);

  const processImage = async () => {
    if (!mainImageFile || !finalPlayerName) {
      setStatus({ severity: "warning", text: "Please choose a screenshot and enter a player name." });
      return;
    }
    if (playerNameError) {
      setStatus({ severity: "error", text: playerNameError });
      return;
    }
    // Check permission before spending an extraction call.
    if (!isAdmin) {
      showNoPermission();
      return;
    }

    try {
      setBusy(true);
      setStatus({ severity: "info", text: "Processing image extraction..." });

      const base64 = await fileToBase64(mainImageFile);
      const extractedData = await extractGameData(base64, "REPORT");

      const freshData = {};
      templateKeys.forEach(key => {
        freshData[key] = labels.reduce((acc, label) => ({ ...acc, [label]: "0" }), {});
      });
      for (const [key, value] of Object.entries(extractedData)) {
        freshData[key] = { ...freshData[key], ...value };
      }

      await setDoc(doc(db, "reports", finalPlayerName), freshData);

      await updateTroopTypeKpt(isAdmin);

      setStructuredResults((prev = []) => {
        const updated = prev.filter(p => p.name !== finalPlayerName);
        return [{ name: finalPlayerName, data: freshData }, ...updated];
      });

      clearMainImage();
      setStatus({ severity: "success", text: `Report for ${finalPlayerName} extracted and global analytics updated.` });
    } catch (err) {
      console.error("Extraction failed", err);
      setStatus({ severity: "error", text: `Extraction failed: ${err.message || "Unknown error"}` });
    } finally {
      setBusy(false);
    }
  };

  const handleCopyGeminiPrompt = async () => {
    try {
      await navigator.clipboard.writeText(GEMINI_REPORT_VIDEO_PROMPT);
      setManualImportError("");
      setStatus({ severity: "success", text: "Gemini video prompt copied." });
    } catch (error) {
      setManualImportError("Could not copy the prompt. Select the prompt text and copy it manually.");
    }
  };

  const handleManualGeminiParse = () => {
    try {
      const rows = parseManualGeminiReportImport(manualGeminiText, playerOptions).map((row) => ({
        ...row,
        selectedPlayerName: row.matchedPlayerName || CUSTOM_PLAYER_VALUE,
        customPlayerName: row.matchedPlayerName ? "" : row.rawPlayerName,
      }));

      if (!rows.length) {
        throw new Error("No report rows were found in the pasted Gemini response.");
      }

      setManualImportRows(rows);
      setManualImportError("");
      setStatus({ severity: "success", text: `Parsed ${rows.length} video report${rows.length === 1 ? "" : "s"} from Gemini.` });
    } catch (error) {
      setManualImportRows([]);
      setManualImportError(error.message || "Could not parse Gemini response.");
    }
  };

  const handleManualImportChoice = (rowId, value) => {
    setManualImportRows((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              selectedPlayerName: value,
              customPlayerName: value === CUSTOM_PLAYER_VALUE ? row.customPlayerName || row.rawPlayerName : "",
            }
          : row,
      ),
    );
  };

  const handleManualImportCustomName = (rowId, value) => {
    setManualImportRows((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, customPlayerName: value } : row)),
    );
  };

  const saveManualGeminiReports = async () => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }

    const rowsToSave = manualImportRows.map((row) => ({
      ...row,
      finalPlayerName: getFinalManualPlayerName(row),
    }));
    const missingName = rowsToSave.find((row) => !row.finalPlayerName);
    if (missingName) {
      setManualImportError("Every Gemini report needs a saved player name before importing.");
      return;
    }

    const invalidName = rowsToSave.find((row) => getPlayerNameError(row.finalPlayerName));
    if (invalidName) {
      setManualImportError(`"${invalidName.finalPlayerName}": ${getPlayerNameError(invalidName.finalPlayerName)}`);
      return;
    }

    const duplicateNames = rowsToSave
      .map((row) => row.finalPlayerName.toLowerCase())
      .filter((name, index, names) => names.indexOf(name) !== index);
    if (duplicateNames.length) {
      setManualImportError("Two imported reports are mapped to the same player. Review duplicates before saving.");
      return;
    }

    try {
      setBusy(true);
      setStatus({ severity: "info", text: "Saving Gemini video reports..." });

      await Promise.all(
        rowsToSave.map((row) => setDoc(doc(db, "reports", row.finalPlayerName), row.data)),
      );

      await updateTroopTypeKpt(isAdmin);

      setStructuredResults((prev = []) => {
        const savedNames = new Set(rowsToSave.map((row) => row.finalPlayerName));
        const updated = prev.filter((player) => !savedNames.has(player.name));
        return [
          ...rowsToSave.map((row) => ({ name: row.finalPlayerName, data: row.data })),
          ...updated,
        ];
      });

      setManualImportRows([]);
      setManualGeminiText("");
      setManualImportError("");
      setStatus({ severity: "success", text: `Saved ${rowsToSave.length} Gemini video report${rowsToSave.length === 1 ? "" : "s"}.` });
    } catch (error) {
      console.error("Manual Gemini import failed", error);
      setManualImportError(error.message || "Could not save Gemini video reports.");
    } finally {
      setBusy(false);
    }
  };

  // Updates the cell and its KPT/LPT immediately; the write happens on blur (handleCommit).
  const handleEdit = (targetPlayerName, tmplKey, key, value) => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }
    let updatedPlayer = null;

    const updatedResults = resultsRef.current.map((player) => {
      if (player.name === targetPlayerName) {
        const newData = {
          ...player.data,
          [tmplKey]: {
            ...player.data[tmplKey],
            [key]: value
          }
        };
        updatedPlayer = { ...player, data: newData };
        return updatedPlayer;
      }
      return player;
    });

    if (!updatedPlayer) return;

    updatedPlayer.data[tmplKey].KPT = calculateEntryKPT(updatedPlayer.data[tmplKey]);
    updatedPlayer.data[tmplKey].LPT = calculateEntryLPT(updatedPlayer.data[tmplKey]);
    updatedPlayer.archerKPT = calculateGroupKPT(updatedPlayer.data, ["T10_archer", "T9_archer", "T8_archer", "T7_archer", "T6_archer"]);
    updatedPlayer.archerLPT = calculateGroupLPT(updatedPlayer.data, ["T10_archer", "T9_archer", "T8_archer", "T7_archer", "T6_archer"]);
    updatedPlayer.cavalryKPT = calculateGroupKPT(updatedPlayer.data, ["T10_cavalry", "T9_cavalry", "T8_cavalry", "T7_cavalry"]);
    updatedPlayer.cavalryLPT = calculateGroupLPT(updatedPlayer.data, ["T10_cavalry", "T9_cavalry", "T8_cavalry", "T7_cavalry"]);

    resultsRef.current = updatedResults;
    dirtyPlayers.current.add(targetPlayerName);
    setStructuredResults(updatedResults);
  };

  const handleCommit = async (targetPlayerName) => {
    if (!isAdmin || !dirtyPlayers.current.has(targetPlayerName)) return;
    const updatedPlayer = resultsRef.current.find((player) => player.name === targetPlayerName);
    if (!updatedPlayer) return;
    dirtyPlayers.current.delete(targetPlayerName);

    try {
      await setDoc(doc(db, "reports", targetPlayerName), {
        ...updatedPlayer.data,
        archerKPT: updatedPlayer.archerKPT,
        archerLPT: updatedPlayer.archerLPT,
        cavalryKPT: updatedPlayer.cavalryKPT,
        cavalryLPT: updatedPlayer.cavalryLPT
      }, { merge: true });

      await updateTroopTypeKpt(isAdmin);

    } catch (err) {
      console.error("Error updating Firestore:", err);
      dirtyPlayers.current.add(targetPlayerName);
      setStatus({ severity: "error", text: `Could not save the edit for ${targetPlayerName}. Edit a value again to retry.` });
    }
  };

  // Save any report still being edited if the page unmounts before the cell blurs.
  const handleCommitRef = useRef(handleCommit);
  useEffect(() => { handleCommitRef.current = handleCommit; });
  useEffect(() => {
    const pending = dirtyPlayers.current;
    return () => {
      Array.from(pending).forEach((name) => handleCommitRef.current(name));
    };
  }, []);

  const requestDelete = (name) => {
    if (!isAdmin) {
      showNoPermission();
      return;
    }
    setDeletePrompt(name);
  };

  const confirmDelete = async () => {
    const name = deletePrompt;
    if (!name) return;
    setDeleteBusy(true);
    try {
      await deleteDoc(doc(db, "reports", name));
      dirtyPlayers.current.delete(name);
      setStructuredResults((prev) => prev.filter((p) => p.name !== name));
      await updateTroopTypeKpt(isAdmin);
      setStatus({ severity: "success", text: `Deleted the report for ${name}.` });
    } catch (error) {
      console.error("Delete failed", error);
      setStatus({ severity: "error", text: `Could not delete the report for ${name}. Please try again.` });
    } finally {
      setDeleteBusy(false);
      setDeletePrompt(null);
    }
  };

  const existingReportNames = new Set(structuredResults.map((player) => player.name));
  const scanDisabled = busy || initialLoading || !mainImageFile || !finalPlayerName || Boolean(playerNameError);

  return (
    <Box>
      <Paper
        elevation={0}
        sx={{
          p: { xs: 2, md: 3 },
          mb: 3,
          borderRadius: 2,
          border: "1px solid rgba(15,23,42,0.08)",
          boxShadow: "0 18px 45px rgba(15,23,42,0.06)",
        }}
      >
        <PageHeader
          title="Reports"
          subtitle="Extract battle report screenshots into troop rows, review KPT/LPT, and keep values editable."
        />

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(220px, 320px) 1fr" }, gap: 2, alignItems: "start" }}>
          <Autocomplete
            freeSolo
            options={playerOptions}
            inputValue={playerName}
            onInputChange={(_, value) => setPlayerName(value)}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Player Name"
                error={Boolean(playerNameError)}
                helperText={
                  playerNameError
                  || (hasExistingReport ? "This player already has a report; scanning replaces it." : "Pick a player or type a new name.")
                }
              />
            )}
          />

          <Box>
            <input type="file" accept="image/*" onChange={handleImageUpload} ref={fileInputRef} className="hidden-data" aria-hidden="true" tabIndex={-1} />
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
              <Button
                variant="outlined"
                startIcon={<AddPhotoAlternateOutlinedIcon />}
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                {mainImageFile ? "Change screenshot" : "Choose screenshot"}
              </Button>
              <Button
                variant="contained"
                onClick={processImage}
                disabled={scanDisabled}
                startIcon={busy ? <CircularProgress size={18} color="inherit" /> : <AutoAwesomeIcon />}
              >
                {busy ? "Working..." : "Upload & Scan"}
              </Button>
            </Box>
            {mainImageUrl && (
              <Box sx={{ position: "relative", display: "inline-block", mt: 1.5 }}>
                <Box
                  component="img"
                  src={mainImageUrl}
                  alt="Selected battle report"
                  sx={{ maxWidth: "100%", width: 220, maxHeight: 160, objectFit: "contain", borderRadius: 1, border: "1px solid rgba(15,23,42,0.12)", backgroundColor: "#fff", display: "block" }}
                />
                <Tooltip title="Remove screenshot">
                  <IconButton
                    size="small"
                    onClick={clearMainImage}
                    aria-label="Remove screenshot"
                    disabled={busy}
                    sx={{ position: "absolute", top: -10, right: -10, minWidth: 28, minHeight: 28, width: 28, height: 28, backgroundColor: "#fff", border: "1px solid rgba(15,23,42,0.12)", "&:hover": { backgroundColor: "#f1f5f9" } }}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Tooltip>
              </Box>
            )}
          </Box>
        </Box>

        <Alert severity={status.severity} sx={{ mt: 2 }}>
          {status.text}
        </Alert>
      </Paper>

      {isAdmin && (
        <Accordion
          disableGutters
          elevation={0}
          slotProps={{ transition: { unmountOnExit: true } }}
          sx={{
            mb: 3,
            borderRadius: 2,
            overflow: "hidden",
            border: "1px solid rgba(15,23,42,0.08)",
            boxShadow: "0 18px 45px rgba(15,23,42,0.06)",
            "&:before": { display: "none" },
          }}
        >
          <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ px: { xs: 2, md: 3 }, "& .MuiAccordionSummary-content": { my: 1.5 } }}>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 900 }}>
                Import from a Gemini video
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Extract many reports at once: run the prompt in Gemini, then paste its JSON here to match and save.
              </Typography>
            </Box>
          </AccordionSummary>
          <AccordionDetails sx={{ px: { xs: 2, md: 3 }, pb: 3 }}>
          <Stack spacing={2}>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            <Typography variant="body2" sx={{ fontWeight: 700, mr: 1 }}>1.</Typography>
            <Button size="small" variant="contained" onClick={handleCopyGeminiPrompt}>
              Copy prompt
            </Button>
            <Button
              size="small"
              component="a"
              href="https://gemini.google.com/app"
              target="_blank"
              rel="noopener noreferrer"
              variant="outlined"
            >
              Open Gemini
            </Button>
            <Button size="small" onClick={() => setShowPrompt((value) => !value)}>
              {showPrompt ? "Hide prompt" : "View prompt"}
            </Button>
          </Box>
          {showPrompt && (
            <TextField
              value={GEMINI_REPORT_VIDEO_PROMPT}
              multiline
              minRows={3}
              maxRows={8}
              InputProps={{ readOnly: true, sx: { fontSize: "0.8rem", fontFamily: "monospace" } }}
              fullWidth
            />
          )}
          <Typography variant="body2" sx={{ fontWeight: 700 }}>2. Paste Gemini's answer below and review the matches.</Typography>
          <TextField
            label="Paste Gemini JSON response"
            value={manualGeminiText}
            onChange={(event) => setManualGeminiText(event.target.value)}
            multiline
            minRows={5}
            fullWidth
          />

          {manualImportError && <Alert severity="warning">{manualImportError}</Alert>}

          <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 1 }}>
            <Button
              variant="outlined"
              onClick={handleManualGeminiParse}
              disabled={!manualGeminiText.trim()}
            >
              Parse Response
            </Button>
          </Box>

          {manualImportRows.length > 0 && (
            <>
              <Divider />
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1, flexWrap: "wrap" }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 900 }}>
                  Review Matched Reports
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Chip
                    size="small"
                    label={`Matched ${manualImportRows.filter((row) => row.selectedPlayerName !== CUSTOM_PLAYER_VALUE).length}`}
                    color="success"
                    variant="outlined"
                  />
                  <Chip
                    size="small"
                    label={`Other ${manualImportRows.filter((row) => row.selectedPlayerName === CUSTOM_PLAYER_VALUE).length}`}
                    color="warning"
                    variant="outlined"
                  />
                </Stack>
              </Box>

              <Stack spacing={1.25}>
                {manualImportRows.map((row) => {
                  const targetName = getFinalManualPlayerName(row);
                  const replacesExisting = targetName && existingReportNames.has(targetName);
                  return (
                  <Box
                    key={row.id}
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", md: "1.1fr 1fr 1fr" },
                      alignItems: "center",
                      gap: 1,
                      p: 1.25,
                      borderRadius: 1,
                      border: "1px solid rgba(15,23,42,0.08)",
                      backgroundColor: "#f8fafc",
                    }}
                  >
                    <Box>
                      <Typography variant="body2" sx={{ fontWeight: 800 }}>
                        {row.rawPlayerName || "Unnamed report"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {row.timestamp ? `${row.timestamp} | ` : ""}Match: {row.matchConfidence}
                      </Typography>
                    </Box>

                    <FormControl size="small" fullWidth>
                      <InputLabel shrink>Save As</InputLabel>
                      <Select
                        value={row.selectedPlayerName}
                        onChange={(event) => handleManualImportChoice(row.id, event.target.value)}
                        label="Save As"
                        notched
                        native
                      >
                        <option value={CUSTOM_PLAYER_VALUE}>Other / custom</option>
                        {playerOptions.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                      </Select>
                    </FormControl>

                    {row.selectedPlayerName === CUSTOM_PLAYER_VALUE ? (
                      <TextField
                        label="Custom Name"
                        size="small"
                        value={row.customPlayerName}
                        onChange={(event) => handleManualImportCustomName(row.id, event.target.value)}
                        error={Boolean(row.customPlayerName && getPlayerNameError(row.customPlayerName))}
                        helperText={replacesExisting ? "Replaces this player's existing report." : undefined}
                        fullWidth
                      />
                    ) : (
                      <Typography variant="body2" color={replacesExisting ? "warning.dark" : "text.secondary"}>
                        {replacesExisting
                          ? `Replaces the existing report for ${row.selectedPlayerName}`
                          : `Will be saved as ${row.selectedPlayerName}`}
                      </Typography>
                    )}
                  </Box>
                  );
                })}
              </Stack>

              <Box sx={{ display: "flex", justifyContent: "flex-end" }}>
                <Button
                  variant="contained"
                  onClick={saveManualGeminiReports}
                  disabled={busy}
                >
                  Save Accepted Reports
                </Button>
              </Box>
            </>
          )}
          </Stack>
          </AccordionDetails>
        </Accordion>
      )}

      {loadError && (
        <Alert
          severity="error"
          sx={{ mb: 2 }}
          action={<Button color="inherit" size="small" onClick={loadReports}>Retry</Button>}
        >
          {loadError}
        </Alert>
      )}

      {initialLoading ? (
        <Stack spacing={1.5}>
          <Skeleton variant="rectangular" height={72} sx={{ borderRadius: 2 }} />
          <Skeleton variant="rectangular" height={72} sx={{ borderRadius: 2 }} />
          <Skeleton variant="rectangular" height={72} sx={{ borderRadius: 2 }} />
        </Stack>
      ) : (
        <ReportResultTable
          structuredResults={structuredResults}
          labels={labels}
          templateKeys={templateKeys}
          onEdit={handleEdit}
          onCommit={handleCommit}
          onDelete={requestDelete}
        />
      )}

      <Dialog open={Boolean(deletePrompt)} onClose={deleteBusy ? undefined : () => setDeletePrompt(null)}>
        <DialogTitle>Delete report?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            This permanently deletes the battle report for <b>{deletePrompt}</b> and updates the global KPT totals. This can't be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeletePrompt(null)} disabled={deleteBusy}>Cancel</Button>
          <Button color="error" variant="contained" onClick={confirmDelete} disabled={deleteBusy}>
            {deleteBusy ? "Deleting..." : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
