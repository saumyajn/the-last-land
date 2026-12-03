import { useEffect, useState } from "react";
import { Grid, TextField, Button, Stack, Box, Typography, Alert, InputAdornment, CircularProgress } from "@mui/material";
import { doc, setDoc, getDoc } from "firebase/firestore";
import { db } from "../../utils/firebase";

import { usePermissionSnackbar } from "../Permissions";

const troopRows = [
  { title: "Archers", fields: [["at10", "T10 Archers"], ["at9", "T9 Archers"], ["at8", "T8 Archers"], ["at7", "T7 Archers"]] },
  { title: "Cavalry", fields: [["ct10", "T10 Cavalry"], ["ct9", "T9 Cavalry"], ["ct8", "T8 Cavalry"], ["ct7", "T7 Cavalry"]] },
  { title: "Siege", fields: [["st10", "T10 Siege"], ["st9", "T9 Siege"], ["st8", "T8 Siege"], ["st7", "T7 Siege"]] },
];

const percentInputProps = { inputMode: "decimal" };
// Keep labels above the field so they never collide with the "%" suffix or placeholder.
const shrinkLabel = { shrink: true };
const percentAdornment = { endAdornment: <InputAdornment position="end">%</InputAdornment> };

export default function FormationForm({ label, formState, setFormState, isAdmin, onSaved }) {
  const docName = (label.toLowerCase().includes("throne") ? "throne_formation" : "tower_formation")
  const [saveError, setSaveError] = useState("");
  const [saveSuccess, setSaveSuccess] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  const { showNoPermission } = usePermissionSnackbar();
  useEffect(() => {
    const fetchData = async () => {
      try {
        const docRef = doc(db, "settings", docName);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setFormState(prev => ({ ...prev, ...docSnap.data() }));
        }
      } catch (error) {
        console.error("Error fetching formation data:", error);
        setLoadError("Saved formation settings could not be loaded. Saving now would overwrite them with the values shown.");
      }
    };
    fetchData();
  }, [docName, setFormState]);

  const calcDamage = (tot, gua) =>
    String((Number(tot) || 0) - (Number(gua) || 0));

  const handleSave = async () => {
    try {
      if (!isAdmin) {
        showNoPermission();
        return;
      }
      setSaveError("");
      setSaveSuccess("");
      setSaving(true);
      const payload = {
        ...formState,
        damage_troops: calcDamage(formState.total, formState.guards),
      };
      await setDoc(doc(db, "settings", docName), payload);
      setFormState(payload);
      onSaved?.(payload);
      setSaveSuccess("Formation saved. The table below was recalculated.");
      if (process.env.NODE_ENV === "development") {
        console.log("Saved", docName);
      }
    } catch (error) {
      console.error("Error saving formation:", error);
      setSaveError("Formation settings could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleChange = key => e => {
    const val = e.target.value;
    setSaveSuccess("");
    setFormState(prev => {
      const next = { ...prev, [key]: val };
      if (key === "total" || key === "guards") {
        next.damage_troops = calcDamage(next.total, next.guards);
      }
      return next;
    });
  };

  const getPercentValue = (key) => Number(formState[key]) || 0;
  const archerPercentTotal = getPercentValue("at10") + getPercentValue("at9") + getPercentValue("at8") + getPercentValue("at7");
  const cavalryPercentTotal = getPercentValue("ct10") + getPercentValue("ct9") + getPercentValue("ct8") + getPercentValue("ct7");
  const siegePercentTotal = getPercentValue("st10") + getPercentValue("st9") + getPercentValue("st8") + getPercentValue("st7");
  const formationPercentTotal = archerPercentTotal + cavalryPercentTotal + siegePercentTotal;
  const isFormationTotalValid = Math.abs(formationPercentTotal - 100) < 0.001;
  const guardsExceedTotal = (Number(formState.guards) || 0) > (Number(formState.total) || 0);

  return (
    <Box sx={{ mb: 2 }}>
      {loadError && <Alert severity="warning" sx={{ mb: 2 }}>{loadError}</Alert>}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            label="Total Troops"
            value={formState.total}
            onChange={handleChange("total")}
            inputProps={{ inputMode: "numeric" }}
            InputLabelProps={shrinkLabel}
            placeholder="0"
            fullWidth
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            label="Guards"
            value={formState.guards}
            onChange={handleChange("guards")}
            inputProps={{ inputMode: "numeric" }}
            InputLabelProps={shrinkLabel}
            placeholder="0"
            error={guardsExceedTotal}
            helperText={guardsExceedTotal ? "Guards is larger than Total Troops." : undefined}
            fullWidth
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <TextField
            label="Damage Troops"
            value={formState.damage_troops}
            inputProps={{ readOnly: true }}
            onFocus={(e) => e.target.select()}
            InputLabelProps={shrinkLabel}
            sx={{ "& .MuiOutlinedInput-root": { backgroundColor: "#f1f5f9" } }}
            title="Total Troops minus Guards"
            fullWidth
          />
        </Grid>
      </Grid>

      {troopRows.map(({ title, fields }) => (
        <Box key={title}>
          <Typography variant="overline" sx={{ display: "block", fontWeight: 800, color: "text.secondary", mt: 2.5, mb: 1, lineHeight: 1.5 }}>
            {title} · % of damage troops
          </Typography>
          <Grid container spacing={2}>
            {fields.map(([key, fieldLabel]) => (
              <Grid size={{ xs: 6, sm: 3 }} key={key}>
                <TextField
                  label={fieldLabel}
                  value={formState[key] ?? ""}
                  onChange={handleChange(key)}
                  inputProps={percentInputProps}
                  InputProps={percentAdornment}
                  InputLabelProps={shrinkLabel}
                  placeholder="0"
                  fullWidth
                />
              </Grid>
            ))}
          </Grid>
        </Box>
      ))}

      <Box
        sx={{
          mt: 2,
          p: 1.25,
          borderRadius: 2,
          border: "1px solid",
          borderColor: isFormationTotalValid ? "rgba(22,163,74,0.28)" : "rgba(220,38,38,0.28)",
          backgroundColor: isFormationTotalValid ? "rgba(22,163,74,0.08)" : "rgba(220,38,38,0.08)",
        }}
      >
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={1}
          justifyContent="space-between"
          alignItems={{ xs: "flex-start", sm: "center" }}
        >
          <Typography variant="body2" sx={{ fontWeight: 800, color: "text.primary" }}>
            Total: {formationPercentTotal.toFixed(1)}%
          </Typography>
          <Typography variant="caption" sx={{ color: "text.secondary", fontWeight: 700 }}>
            Archers {archerPercentTotal.toFixed(1)}% | Cavalry {cavalryPercentTotal.toFixed(1)}% | Siege {siegePercentTotal.toFixed(1)}%
          </Typography>
        </Stack>
        {!isFormationTotalValid && (
          <Typography variant="caption" sx={{ display: "block", mt: 0.5, color: "error.dark", fontWeight: 700 }}>
            Percentages should add up to 100%. You can still save, but troop splits won't match Damage Troops.
          </Typography>
        )}
      </Box>
      <Stack direction="row" justifyContent="flex-end" mt={2}>
        <Button
          variant="contained"
          size="small"
          onClick={handleSave}
          disabled={saving}
          startIcon={saving ? <CircularProgress size={14} color="inherit" /> : null}
        >
          Save
        </Button>
      </Stack>
      {saveError && <Alert severity="error" sx={{ mt: 1 }}>{saveError}</Alert>}
      {saveSuccess && <Alert severity="success" sx={{ mt: 1 }} onClose={() => setSaveSuccess("")}>{saveSuccess}</Alert>}
    </Box>
  );
}
