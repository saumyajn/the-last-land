import React, { useCallback, useContext, useEffect, useMemo, useState, lazy, Suspense } from "react";
import { Alert, Autocomplete, Box, Paper, TextField, Stack, Skeleton } from "@mui/material";
import ImageUpload from "./ImageUpload";
import PageHeader from "../PageHeader";
import { usePermissionSnackbar } from "../Permissions";
import { AuthContext } from "../../utils/authContext";
import { updateDocument, deleteDocument } from "../../utils/dbActions";
import { DEFAULT_STAT_WEIGHTS, DESIRED_STAT_KEYS } from "../../utils/appConstants";
import { loadStatsAndWeights, readDocumentData } from "../../utils/firestoreReads";
import { calculateStatOutputs, getPlayerMultiplier } from "../../utils/statCalculations";
import { getNumber } from "../../utils/calcs";
import { cleanPlayerName, findExistingPlayerName, getPlayerNameError } from "../../utils/playerNames";

const RawText = lazy(() => import("./RawData"));
const DataTable = lazy(() => import("./DataTable"));

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const getStructuredExtraction = (entry) => {
  if (!isPlainObject(entry)) return null;
  if (isPlainObject(entry.data)) return entry.data;
  if ("text" in entry || "words" in entry) return null;
  return entry;
};

const toAttributeValue = (value) => {
  if (value === undefined || value === null || value === "") return "NA";
  return String(value).replace(/-/g, "");
};

const mergeStructuredAttributes = (entries, desiredKeys) =>
  desiredKeys.reduce((attributes, key) => {
    const source = entries.find((entry) => entry[key] !== undefined && entry[key] !== null && entry[key] !== "");
    attributes[key] = source ? toAttributeValue(source[key]) : "NA";
    return attributes;
  }, {});

const formatRawExtractedValues = (attributes, desiredKeys) =>
  desiredKeys
    .filter((key) => attributes[key] !== undefined)
    .map((key) => `${key} = ${attributes[key]}`)
    .join("\n");

const summarizeKeys = (keys) => `${keys.slice(0, 6).join(", ")}${keys.length > 6 ? ", ..." : ""}`;

let statsBootstrapPromise = null;

const loadStatsBootstrap = () => {
  if (!statsBootstrapPromise) {
    statsBootstrapPromise = loadStatsAndWeights().finally(() => {
      statsBootstrapPromise = null;
    });
  }

  return statsBootstrapPromise;
};

export default function StatsPage() {
  const { isAdmin } = useContext(AuthContext);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState("");
  const [extractWarning, setExtractWarning] = useState("");
  const [dataTable, setDataTable] = useState({});
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const { showNoPermission } = usePermissionSnackbar();
  const [statWeights, setStatWeights] = useState(DEFAULT_STAT_WEIGHTS);

  const playerNames = useMemo(() => Object.keys(dataTable).sort((a, b) => a.localeCompare(b)), [dataTable]);
  const nameError = name.trim() ? getPlayerNameError(name) : "";
  const existingName = findExistingPlayerName(name, playerNames);
  const nameHelper = nameError
    || (existingName && existingName !== cleanPlayerName(name)
      ? `A player named "${existingName}" already exists. Pick it from the list to update that record.`
      : existingName
        ? "Existing player: the upload will update this record."
        : cleanPlayerName(name)
          ? "New player: a new record will be created."
          : " ");

  useEffect(() => {
    let mounted = true;
    const runWhenIdle = window.requestIdleCallback || ((callback) => window.setTimeout(callback, 0));
    const cancelIdle = window.cancelIdleCallback || window.clearTimeout;

    const fetchData = async () => {
      setStatsLoading(true);
      setStatsError("");

      try {
        const { stats, weights } = await loadStatsBootstrap();
        if (mounted && weights) {
          setStatWeights(weights);
        }

        if (mounted) setDataTable(stats);
      } catch (error) {
        console.error("Error loading stats from Firestore:", error);
        if (mounted) {
          setStatsError("Saved player stats could not be loaded. You can still upload and extract a new image.");
        }
      } finally {
        if (mounted) setStatsLoading(false);
      }
    };

    const idleId = runWhenIdle(fetchData);
    return () => {
      mounted = false;
      cancelIdle(idleId);
    };
  }, []);

  const handleDelete = async (playerName) => {
    const success = await deleteDocument("stats", playerName, isAdmin, showNoPermission);
    if (success) {
      setDataTable((prev) => {
        const updated = { ...prev };
        delete updated[playerName];
        return updated;
      });
    } else if (isAdmin) {
      setStatsError(`Could not delete ${playerName}. Please try again.`);
    }
    return success;
  };

  const handleUpdate = async (playerName, data, previousName) => {
    setDataTable((prev) => {
      const next = { ...prev, [playerName]: data };
      if (previousName) delete next[previousName];
      return next;
    });
    const saved = await updateDocument("stats", playerName, data, isAdmin, showNoPermission);
    if (!saved) setStatsError(`Could not save stats for ${playerName}. The displayed edit is not saved; retry it.`);
    else setStatsError((current) => current.startsWith("Could not save stats for") ? "" : current);
    return saved;
  };

  const handleImageUpload = useCallback((event) => {
    const files = Array.from(event.target.files);
    if (files.length) {
      setText("");
    }
  }, []);

  // Returns true when the record was extracted and saved, so the uploader only
  // clears the selected screenshots after a successful save.
  const extractText = async (extractedResults) => {
    const playerName = cleanPlayerName(name);
    if (!extractedResults || !extractedResults.length || !playerName) return false;

    const validationError = getPlayerNameError(playerName);
    if (validationError) {
      setNameTouched(true);
      setStatsError(validationError);
      return false;
    }

    setLoading(true);
    setStatsError("");
    setExtractWarning("");

    try {
      const failedExtraction = extractedResults.find((entry) => String(entry || "").startsWith("Error:"));
      if (failedExtraction) {
        throw new Error(failedExtraction);
      }

      const structuredEntries = extractedResults
        .map(getStructuredExtraction)
        .filter(Boolean);

      if (!structuredEntries.length) {
        throw new Error("The extraction response was empty or invalid. The saved player data was not changed.");
      }

      let attributes = mergeStructuredAttributes(structuredEntries, DESIRED_STAT_KEYS);
      let missingKeys = DESIRED_STAT_KEYS.filter((key) => attributes[key] === "NA");

      const extractedCount = DESIRED_STAT_KEYS.length - missingKeys.length;

      if (extractedCount === 0) {
        throw new Error("No recognizable stat labels were found. The saved player data was not changed.");
      }

      // The extractor returns 0 for stats it couldn't read, and a 0 troop stat
      // makes every damage output 0, so surface zeros for review.
      const zeroKeys = DESIRED_STAT_KEYS.filter((key) => attributes[key] !== "NA" && getNumber(attributes[key]) === 0);
      const warnings = [];
      if (missingKeys.length) {
        warnings.push(`Extracted ${extractedCount}/${DESIRED_STAT_KEYS.length} stat fields. Missing: ${summarizeKeys(missingKeys)}`);
      }
      if (zeroKeys.length) {
        warnings.push(`${zeroKeys.length} field${zeroKeys.length === 1 ? "" : "s"} came back as 0 and may not have been read: ${summarizeKeys(zeroKeys)}. A 0 troop stat sets that player's damage to 0, so check these in the table below.`);
      }
      setExtractWarning(warnings.join(" "));

      setText(formatRawExtractedValues(attributes, DESIRED_STAT_KEYS));

      attributes["Archer Atlantis"] = "0";
      attributes["Cavalry Atlantis"] = "0";
      attributes["Siege Atlantis"] = "0";
      const existingPlayer = dataTable[playerName] ?? await readDocumentData("stats", playerName);
      attributes.Multiplier = getPlayerMultiplier(existingPlayer);

      const calculatedStats = calculateStatOutputs(attributes, statWeights);
      Object.assign(attributes, calculatedStats);

      if (!await handleUpdate(playerName, attributes)) {
        throw new Error(`Could not save stats for ${playerName}. Please retry the upload.`);
      }
      return true;
    } catch (error) {
      console.error("Error extracting player stats:", error);
      setStatsError(error.message || "Could not extract player stats from the uploaded image.");
      return false;
    } finally {
      setLoading(false);
    }
  };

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
          title="Data Upload"
          subtitle="Extract player stat screenshots, review calculated fields, and update saved player records."
        />
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(240px, 1fr) 2fr" }, gap: 2, alignItems: "start" }}>
        <Autocomplete
          freeSolo
          options={playerNames}
          inputValue={name}
          onInputChange={(_, value) => setName(value)}
          onBlur={() => setNameTouched(true)}
          loading={statsLoading}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Enter Name"
              error={Boolean(nameTouched && nameError)}
              helperText={nameHelper.trim() ? nameHelper : undefined}
              fullWidth
            />
          )}
        />
        <ImageUpload
          onUpload={handleImageUpload}
          onExtract={extractText}
          loading={loading}
          disabled={statsLoading || Boolean(nameError)}
          disabledReason={statsLoading ? "Loading saved players..." : nameError}
          name={name}
        />
        </Box>
      </Paper>

      {statsError && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setStatsError("")}>
          {statsError}
        </Alert>
      )}
      {extractWarning && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setExtractWarning("")}>
          {extractWarning}
        </Alert>
      )}

      <Suspense fallback={<Stack spacing={1}>
        <Skeleton variant="rectangular" height={40} />
        <Skeleton variant="rectangular" height={40} />
        <Skeleton variant="rectangular" height={40} />
      </Stack>}>
        {statsLoading && (
          <Stack spacing={1} sx={{ mb: 3 }}>
            <Skeleton variant="rectangular" height={36} />
            <Skeleton variant="rectangular" height={36} />
            <Skeleton variant="rectangular" height={36} />
          </Stack>
        )}
        {!statsLoading && Object.keys(dataTable).length === 0 && !statsError && (
          <Alert severity="info" sx={{ mb: 2 }}>
            No saved players yet. Enter a name and upload a stat screenshot to create the first record.
          </Alert>
        )}
        {Object.entries(dataTable).length > 0 && (
          <DataTable
            tableData={dataTable}
            desiredKeys={DESIRED_STAT_KEYS}
            onDelete={handleDelete}
            onUpdate={handleUpdate}
            isAdmin={isAdmin}
            statWeights={statWeights}
            setStatWeights={setStatWeights}
          />
        )}
        <RawText text={text} />
      </Suspense>
    </Box>
  );
}
