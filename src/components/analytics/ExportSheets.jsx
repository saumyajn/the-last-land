import { useState } from 'react';
import { Button, CircularProgress, Alert, Box } from '@mui/material';
import { doc, getDoc } from "firebase/firestore";
import { db } from "../../utils/firebase";
import CloudUploadIcon from '@mui/icons-material/CloudUpload';

const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbzJHdTikXXDtiI0zAgYicFi4Rv9i4MGf6ZyXXjSV8c0XM1lnEglh55N-GdB8F2QdRTF/exec";

export default function ExportToGoogleSheet() {
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState(null);

  const handleExport = async () => {
    setExporting(true);
    setStatus(null);

    try {
      const [troopSnap, archerSnap, cavalrySnap] = await Promise.all([
        getDoc(doc(db, "analytics", "troop_type_summary")),
        getDoc(doc(db, "analytics", "archer_final")),
        getDoc(doc(db, "analytics", "cavalry_final"))
      ]);

      const payload = {
        troop_summary: troopSnap.exists() ? troopSnap.data() : {},
        archer_final: archerSnap.exists() ? archerSnap.data() : {},
        cavalry_final: cavalrySnap.exists() ? cavalrySnap.data() : {}
      };

       await fetch(GOOGLE_SCRIPT_URL, {
        method: "POST",
        mode: "no-cors", // Standard for Apps Script redirects
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      // "no-cors" requests return an opaque response, so the browser can't tell whether
      // the Apps Script succeeded. Only claim what we know: the data was sent.
      setStatus({ type: 'info', msg: "Export sent to Google Sheets. Open the sheet to confirm the new report tab was created." });
    } catch (err) {
      console.error("Export Error:", err);
      setStatus({ type: 'error', msg: "Export could not be sent. Check your connection and try again." });
    } finally {
      setExporting(false);
    }
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", alignItems: { xs: "stretch", sm: "flex-end" }, maxWidth: 420 }}>
      <Button
        variant="outlined"
        color="secondary"
        size="small"
        startIcon={exporting ? <CircularProgress size={16} color="inherit" /> : <CloudUploadIcon />}
        onClick={handleExport}
        disabled={exporting}
        sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap', backgroundColor: '#fff' }}
      >
        {exporting ? "Exporting..." : "Export to Sheets"}
      </Button>
      {status && (
        <Alert severity={status.type} onClose={() => setStatus(null)} sx={{ mt: 1, py: 0 }}>
          {status.msg}
        </Alert>
      )}
    </Box>
  );
}
