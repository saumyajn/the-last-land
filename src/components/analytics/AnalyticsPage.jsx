import { useContext, useEffect, useState, } from "react";
import { onSnapshot, doc, setDoc } from "firebase/firestore";
import { db } from "../../utils/firebase";
import {
    Box,
    Typography,
    Accordion,
    AccordionSummary,
    AccordionDetails,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Paper,
    Alert, Skeleton, Stack,
    TableFooter
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import AnalyticsSummary from "./AnalyticsSummary";
import ExportToGoogleSheet from './ExportSheets';
import PageHeader from "../PageHeader";
import { AuthContext } from "../../utils/authContext";
import { TROOP_ORDER } from "../../utils/appConstants";
import { calculateTroopTypeSummary } from "../../utils/troopSummaryCalculations";
import { computeLPT } from "../../utils/kptCalculations";

export default function AnalyticsPage() {
    const { isAdmin } = useContext(AuthContext);
    const [combinedData, setCombinedData] = useState({});
    const [loading, setLoading] = useState(true);
    const [hasSummary, setHasSummary] = useState(true);
    const [loadError, setLoadError] = useState("");

    useEffect(() => {
        setLoading(true);
        const summaryRef = doc(db, "analytics", "troop_type_kpt");

        const unsubscribe = onSnapshot(summaryRef, async (docSnap) => {
            setLoadError("");
            setHasSummary(docSnap.exists());
            if (docSnap.exists()) {
                const data = docSnap.data();
                setCombinedData(data);
                const summary = calculateTroopTypeSummary(data);

                if (isAdmin) {
                    try {
                        await setDoc(doc(db, "analytics", "troop_type_summary"), {
                            ...summary,
                            updatedAt: new Date().toISOString()
                        });
                    } catch (err) {
                        console.error("Error updating troop type summary in DB:", err);
                    }
                }
            } else {
                console.warn("No KPT summary found in DB");
            }
            setLoading(false);
        }, (error) => {
            console.error("Error listening to summary:", error);
            setLoadError("The KPT summary could not be loaded. Check your connection and reload the page.");
            setLoading(false);
        });

        return () => unsubscribe();
    }, [isAdmin]);

    if (loading) return (
        <Stack spacing={1}>
            <Skeleton variant="rectangular" height={60} />
            <Skeleton variant="rectangular" height={60} />
            <Skeleton variant="rectangular" height={60} />
        </Stack>
    );

    const summary = calculateTroopTypeSummary(combinedData);
    const { totals, troopDetails } = summary;
    const totalMarchSize = totals.totalMarchSize;
    const formatCount = (value) => (Number(value) || 0).toLocaleString();

    return (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <PageHeader
                title="Analytics"
                subtitle="Troop-type outcomes, per-player KPT/LPT rankings, and spreadsheet export."
                actions={isAdmin ? <ExportToGoogleSheet /> : null}
                sx={{ mb: 0 }}
            />
            {loadError && <Alert severity="error">{loadError}</Alert>}
            {!loadError && !hasSummary && (
                <Alert severity="info">
                    No troop KPT summary yet. It is created automatically when the first battle report is saved on the Reports page.
                </Alert>
            )}
            <Accordion
                defaultExpanded
                disableGutters
                sx={{
                    borderRadius: 2,
                    overflow: "hidden",
                    border: "1px solid rgba(15,23,42,0.08)",
                    boxShadow: "0 18px 45px rgba(15,23,42,0.06)",
                    "&:before": { display: "none" },
                }}
            >
                <AccordionSummary expandIcon={<ExpandMoreIcon />} sx={{ backgroundColor: "background.paper" }}>
                    <Box>
                        <Typography variant="h5" sx={{ fontWeight: 900, color: "text.primary" }}>Troop Type KPT/LPT Summary</Typography>
                        <Typography variant="body2" color="text.secondary">
                            Aggregated report outcomes and calculated march share by troop type.
                        </Typography>
                    </Box>
                </AccordionSummary>
                <AccordionDetails>
                    <TableContainer component={Paper} elevation={0} sx={{ borderRadius: 1, border: "1px solid rgba(15,23,42,0.08)" }}>
                        <Table size="small" sx={{ minWidth: 720, "& td, & th": { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } }}>
                            <TableHead>
                                <TableRow>
                                    <TableCell>Troop Type</TableCell>
                                    <TableCell align="right">Kills</TableCell>
                                    <TableCell align="right">Losses</TableCell>
                                    <TableCell align="right">Wounded</TableCell>
                                    <TableCell align="right">Survivors</TableCell>
                                    <TableCell align="right">KPT</TableCell>
                                    <TableCell align="right">LPT</TableCell>
                                    <TableCell align="right">March Size</TableCell>
                                    <TableCell align="right">% of March</TableCell>
                                </TableRow>
                            </TableHead>
                            <TableBody>
                                {TROOP_ORDER.map((type) => {
                                    const stats = combinedData[type] || {
                                        Kills: 0, Losses: 0, Wounded: 0, Survivors: 0, KPT: "0.00", LPT: "0.00"
                                    };

                                    const summaryStats = troopDetails[type] || {};
                                    const marchSize = summaryStats.calculatedMarchSize || 0;
                                    const marchPercent = summaryStats.marchPercentage || "0.00%";
                                    const lpt = summaryStats.LPT ?? stats.LPT ?? computeLPT(stats.Losses || 0, stats.Wounded || 0, stats.Survivors || 0);

                                    return (
                                    <TableRow key={type}>
                                        <TableCell sx={{ whiteSpace: "nowrap" }}>{type.replace("_", " ")}</TableCell>
                                        <TableCell align="right">{formatCount(stats.Kills)}</TableCell>
                                        <TableCell align="right">{formatCount(stats.Losses)}</TableCell>
                                        <TableCell align="right">{formatCount(stats.Wounded)}</TableCell>
                                        <TableCell align="right">{formatCount(stats.Survivors)}</TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 'bold' }}>
                                            {stats.KPT}
                                        </TableCell>
                                        <TableCell align="right" sx={{ fontWeight: 'bold' }}>
                                            {lpt}
                                        </TableCell>
                                        <TableCell align="right">{formatCount(marchSize)}</TableCell>
                                        <TableCell align="right">{marchPercent}</TableCell>
                                    </TableRow>
                                )})}
                            </TableBody>
                            <TableFooter>
                                <TableRow>
                                    <TableCell><b>Total</b></TableCell>
                                    <TableCell align="right">{formatCount(totals.Kills)}</TableCell>
                                    <TableCell align="right">{formatCount(totals.Losses)}</TableCell>
                                    <TableCell align="right">{formatCount(totals.Wounded)}</TableCell>
                                    <TableCell align="right">{formatCount(totals.Survivors)}</TableCell>
                                    <TableCell align="right">{totals.KPT}</TableCell>
                                    <TableCell align="right">{totals.LPT}</TableCell>
                                    <TableCell align="right">{formatCount(totalMarchSize)}</TableCell>
                                    <TableCell align="right">100.00%</TableCell>
                                </TableRow>
                            </TableFooter>
                        </Table>
                    </TableContainer>
                </AccordionDetails>
            </Accordion>
            <AnalyticsSummary isAdmin={isAdmin} />
        </Box>
    );
}
