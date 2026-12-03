import DeleteIcon from "@mui/icons-material/Delete";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import SearchIcon from "@mui/icons-material/Search";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  InputAdornment,
  TextField,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
  IconButton,
} from "@mui/material";
import { useState, useMemo } from "react";
import Snackbar from "@mui/material/Snackbar";
import MuiAlert from "@mui/material/Alert";
import {
  calculateEntryKPT,
  calculateEntryLPT,
  calculateGroupKPT,
  calculateGroupLPT,
} from "../../utils/kptCalculations";

const archerKeys = ["T10_archer", "T9_archer", "T8_archer", "T7_archer", "T6_archer"];
const cavalryKeys = ["T10_cavalry", "T9_cavalry", "T8_cavalry", "T7_cavalry"];
const siegeKeys = ["T10_siege",  "T8_siege"];
const EXPAND_ALL_THRESHOLD = 3;

export default function ReportResultTable({
  structuredResults,
  labels,
  templateKeys,
  onEdit,
  onCommit,
  onDelete
}) {
  const [copyStatus, setCopyStatus] = useState(null);
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState({});

  const handleKPT = (data) => calculateEntryKPT(data);
  const handleLPT = (data) => calculateEntryLPT(data);

  const handleCopy = (player) => {
    let text = `📋 ${player.name}\n\n`;

    text += "Type\t" + labels.join("\t") + "\tKPT\tLPT\n";

    templateKeys.forEach((tmplKey) => {
      const rowData = player.data?.[tmplKey] || {};
      const kpt = handleKPT(rowData);
      const lpt = handleLPT(rowData);

      text += tmplKey + "\t";
      labels.forEach((label) => {
        text += (rowData[label] || "0") + "\t";
      });
      text += `${kpt}\t${lpt}\n`;
    });

    navigator.clipboard.writeText(text)
      .then(() => setCopyStatus({ severity: "success", text: `${player.name}'s table copied!` }))
      .catch((err) => {
        console.error('Failed to copy text: ', err);
        setCopyStatus({ severity: "error", text: "Could not copy. Your browser blocked clipboard access." });
      });
  };

  const memoizedPlayers = useMemo(() => {
    return structuredResults.map(player => ({
      ...player,
      archerKPT: calculateGroupKPT(player.data, archerKeys),
      cavalryKPT: calculateGroupKPT(player.data, cavalryKeys),
      siegeKPT: calculateGroupKPT(player.data, siegeKeys),
      archerLPT: calculateGroupLPT(player.data, archerKeys),
      cavalryLPT: calculateGroupLPT(player.data, cavalryKeys),
      siegeLPT: calculateGroupLPT(player.data, siegeKeys)
    }));
  }, [structuredResults]);

  const visiblePlayers = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return memoizedPlayers;
    return memoizedPlayers.filter((player) => player.name.toLowerCase().includes(query));
  }, [filter, memoizedPlayers]);

  // With a few reports, show everything; with many, start collapsed so the list is scannable.
  const isExpanded = (name) => expanded[name] ?? memoizedPlayers.length <= EXPAND_ALL_THRESHOLD;

  if (!memoizedPlayers.length) {
    return (
      <MuiAlert severity="info">
        No battle reports saved yet. Scan a screenshot or import Gemini video results above.
      </MuiAlert>
    );
  }

  return (
    <>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1.5, flexWrap: "wrap", mb: 1.5 }}>
        <Typography variant="h6" sx={{ fontWeight: 900 }}>
          Saved Reports ({memoizedPlayers.length})
        </Typography>
        <TextField
          size="small"
          placeholder="Filter players"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          inputProps={{ "aria-label": "Filter reports by player" }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }}
          sx={{ width: { xs: "100%", sm: 240 } }}
        />
      </Box>

      {visiblePlayers.length === 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ py: 2 }}>
          No reports match "{filter}".
        </Typography>
      )}

      {visiblePlayers.map((player) => {
        const { archerKPT, cavalryKPT, siegeKPT, archerLPT, cavalryLPT, siegeLPT } = player;

        return (
          <Accordion
            key={player.name}
            expanded={isExpanded(player.name)}
            onChange={(_, open) => setExpanded((prev) => ({ ...prev, [player.name]: open }))}
            slotProps={{ transition: { unmountOnExit: true } }}
            disableGutters
            elevation={0}
            sx={{ mb: 1, borderRadius: 2, overflow: "hidden", border: "1px solid rgba(15,23,42,0.08)", boxShadow: "none", "&:before": { display: "none" }, "&.Mui-expanded": { boxShadow: "0 12px 30px rgba(15,23,42,0.07)" } }}
          >
            {/* Actions sit beside the summary (not inside it) so buttons are never nested in the header button. */}
            <Box sx={{ display: "flex", alignItems: "center", pr: 1 }}>
              <AccordionSummary
                expandIcon={<ExpandMoreIcon />}
                sx={{ flex: 1, minWidth: 0, flexDirection: "row-reverse", gap: 1, pl: 1, "& .MuiAccordionSummary-content": { my: 1.25, minWidth: 0 } }}
              >
                <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "minmax(120px, 1fr) repeat(3, 132px)" }, alignItems: "center", gap: { xs: 0.5, md: 2 }, width: "100%", minWidth: 0 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {player.name}
                  </Typography>
                  <Box sx={{ display: { xs: "flex", md: "contents" }, gap: 2, flexWrap: "wrap" }}>
                    {[
                      ["Archer", archerKPT, archerLPT],
                      ["Cavalry", cavalryKPT, cavalryLPT],
                      ["Siege", siegeKPT, siegeLPT],
                    ].map(([groupLabel, kpt, lpt]) => (
                      <Box key={groupLabel} sx={{ lineHeight: 1.2 }}>
                        <Typography variant="caption" color="text.secondary" sx={{ display: "block", fontWeight: 700 }}>{groupLabel}</Typography>
                        <Typography variant="body2" sx={{ fontVariantNumeric: "tabular-nums", color: Number(kpt) > 0 ? "text.primary" : "text.disabled" }}>
                          <b>{kpt}</b> <Box component="span" sx={{ color: "text.secondary" }}>/ {lpt}</Box>
                        </Typography>
                      </Box>
                    ))}
                  </Box>
                </Box>
              </AccordionSummary>
              <Tooltip title="Copy table">
                <IconButton color="primary" size="small" aria-label={`Copy ${player.name} report`} onClick={() => handleCopy(player)}>
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              </Tooltip>
              <Tooltip title="Delete report">
                <IconButton color="error" size="small" aria-label={`Delete ${player.name} report`} onClick={() => onDelete(player.name)}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Box>
            <AccordionDetails sx={{ pt: 0 }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1 }}>
                Values under each troop type are KPT / LPT. Edits save when you leave a cell.
              </Typography>
              <TableContainer sx={{ borderRadius: 1, border: "1px solid rgba(15,23,42,0.08)" }}>
                <Table size="small" sx={{ minWidth: 560 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Type</TableCell>
                      {labels.map((label) => (
                        <TableCell key={label} align="right">{label}</TableCell>
                      ))}
                      <TableCell align="right">KPT</TableCell>
                      <TableCell align="right">LPT</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {templateKeys.map((tmplKey) => {
                      const rowData = player.data?.[tmplKey] || {};
                      const kpt = handleKPT(rowData);
                      const lpt = handleLPT(rowData);

                      return (
                        <TableRow key={tmplKey} hover>
                          <TableCell sx={{ whiteSpace: "nowrap" }}>{tmplKey.replace("_", " ")}</TableCell>
                          {labels.map((label) => (
                            <TableCell key={label} align="right">
                              <TextField
                                size="small"
                                value={rowData[label] ?? "0"}
                                onChange={(e) => onEdit(player.name, tmplKey, label, e.target.value)}
                                onBlur={() => onCommit?.(player.name)}
                                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.querySelector("input")?.blur(); }}
                                onFocus={(e) => e.target.select?.()}
                                inputProps={{
                                  inputMode: "numeric",
                                  "aria-label": `${label} for ${tmplKey} (${player.name})`,
                                  style: { textAlign: "right", fontVariantNumeric: "tabular-nums" },
                                }}
                                sx={{ width: 104 }}
                              />
                            </TableCell>
                          ))}

                          <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>{kpt}</TableCell>
                          <TableCell align="right" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}>{lpt}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </TableContainer>
            </AccordionDetails>
          </Accordion>
        );
      })}
      <Snackbar
        open={Boolean(copyStatus)}
        autoHideDuration={2500}
        onClose={() => setCopyStatus(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <MuiAlert
          elevation={6}
          variant="filled"
          severity={copyStatus?.severity || "success"}
          onClose={() => setCopyStatus(null)}
          sx={{ width: "100%" }}
        >
          {copyStatus?.text}
        </MuiAlert>
      </Snackbar>
    </>
  );
}
