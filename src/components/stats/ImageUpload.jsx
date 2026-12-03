import { Alert, Button, Box, CircularProgress, Paper, Snackbar, IconButton, Typography } from "@mui/material";
import CloseIcon from '@mui/icons-material/Close';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import * as React from "react";
import { extractGameData, fileToBase64 } from "../../utils/googleVisions";

let previewIdCounter = 0;
const nextPreviewId = () => {
    previewIdCounter += 1;
    return `preview-${previewIdCounter}`;
};

export default function ImageUpload({ onUpload, onExtract, name, loading: parentLoading, disabled: parentDisabled = false, disabledReason = "" }) {
    const fileInputRef = React.useRef();
    const [pasteSnackbarOpen, setPasteSnackbarOpen] = React.useState(false);
    const [extractionError, setExtractionError] = React.useState("");
    const [isDragging, setIsDragging] = React.useState(false);

    // Each entry: { id, url, file }
    const [items, setItems] = React.useState([]);
    const itemsRef = React.useRef([]);

    const [loading, setLoading] = React.useState(false);
    const hasName = Boolean(name.trim());
    const isBusy = loading || parentLoading;

    const clearFiles = React.useCallback(() => {
        itemsRef.current.forEach((item) => URL.revokeObjectURL(item.url));
        itemsRef.current = [];
        setItems([]);

        if (fileInputRef.current) {
            fileInputRef.current.value = "";
        }
    }, []);

    const handleFiles = React.useCallback((fileList) => {
        const filesArray = Array.from(fileList).filter((file) => file.type.startsWith("image/"));
        if (!filesArray.length) return;

        setExtractionError("");
        const newItems = filesArray.map((file) => ({ id: nextPreviewId(), url: URL.createObjectURL(file), file }));
        setItems(prev => [...prev, ...newItems]);

        if (onUpload) {
            onUpload({ target: { files: filesArray } });
        }
    }, [onUpload]);

    React.useEffect(() => {
        const handlePaste = (event) => {
            const items = event.clipboardData?.items;
            if (!items) return;

            const pastedFiles = [];
            for (const item of items) {
                if (item.type.startsWith("image/")) {
                    const file = item.getAsFile();
                    if (file) pastedFiles.push(file);
                }
            }

            if (pastedFiles.length) {
                handleFiles(pastedFiles);
                setPasteSnackbarOpen(true);
            }
        };

        window.addEventListener("paste", handlePaste);
        return () => window.removeEventListener("paste", handlePaste);
    }, [handleFiles]);

    React.useEffect(() => {
        itemsRef.current = items;
    }, [items]);

    React.useEffect(() => {
        return () => {
            itemsRef.current.forEach((item) => URL.revokeObjectURL(item.url));
        };
    }, []);

    const handleUploadClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleInputChange = (e) => {
        handleFiles(e.target.files);
        // Allow picking the same file again after removing it.
        e.target.value = "";
    };

    const deleteImage = (id) => {
        setItems(prev => {
            const target = prev.find((item) => item.id === id);
            if (target) URL.revokeObjectURL(target.url);
            return prev.filter((item) => item.id !== id);
        });
    };

    const handleDrop = (event) => {
        event.preventDefault();
        setIsDragging(false);
        if (event.dataTransfer?.files?.length) handleFiles(event.dataTransfer.files);
    };

    const handleExtractClick = async () => {
        if (items.length === 0 || !hasName || parentDisabled) return;

        setLoading(true);
        setExtractionError("");
        try {
            const extractedResults = await Promise.all(
                items.map(async ({ file }) => {
                    const base64String = await fileToBase64(file);
                    return extractGameData(base64String, "STATS");
                })
            );

            const saved = onExtract ? await onExtract(extractedResults) : true;
            // Keep the screenshots when the parent couldn't save, so the user can retry.
            if (saved !== false) clearFiles();

        } catch (error) {
            console.error("Extraction failed", error);
            setExtractionError(error?.message || "Failed to extract text from the uploaded image.");
        } finally {
            setLoading(false);
        }
    };

    const extractDisabled = !items.length || isBusy || !hasName || parentDisabled;
    const helperText = !hasName
        ? "Enter a player name, then drop or paste (Ctrl+V) screenshots here."
        : parentDisabled && disabledReason
            ? disabledReason
            : items.length
                ? `${items.length} screenshot${items.length === 1 ? "" : "s"} ready.`
                : "Drop or paste (Ctrl+V) screenshots here.";

    return (
        <Box>
            <input
                type="file"
                accept="image/*"
                multiple
                onChange={handleInputChange}
                ref={fileInputRef}
                className="hidden-data"
                aria-hidden="true"
                tabIndex={-1}
            />

            <Box
                onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                sx={{
                    p: 1.5,
                    minHeight: 56,
                    borderRadius: 2,
                    border: "2px dashed",
                    borderColor: isDragging ? "primary.main" : "rgba(15,23,42,0.16)",
                    backgroundColor: isDragging ? "primary.light" : "#f8fafc",
                    transition: "background-color 150ms ease, border-color 150ms ease",
                }}
            >
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap" }}>
                    <Button
                        variant="outlined"
                        onClick={handleUploadClick}
                        startIcon={<AddPhotoAlternateOutlinedIcon />}
                    >
                        Add screenshots
                    </Button>

                    <Button
                        variant="contained"
                        onClick={handleExtractClick}
                        disabled={extractDisabled}
                        startIcon={isBusy ? <CircularProgress size={18} color="inherit" /> : <AutoAwesomeIcon />}
                    >
                        {isBusy ? "Extracting..." : "Extract stats"}
                    </Button>

                    <Typography variant="body2" color="text.secondary" sx={{ flex: "1 1 220px" }}>
                        {helperText}
                    </Typography>
                </Box>

                {items.length > 0 && (
                    <Paper elevation={0} sx={{ mt: 2, p: 1.5, borderRadius: 2, display: "flex", gap: 2, flexWrap: "wrap", border: "1px solid rgba(15,23,42,0.08)" }}>
                        {items.map((item, idx) => (
                            <Box key={item.id} sx={{ position: "relative", width: 120, height: 120 }}>
                                <Box
                                    component="img"
                                    src={item.url}
                                    alt={`Screenshot ${idx + 1}`}
                                    sx={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: 1, display: "block", backgroundColor: "#fff", border: "1px solid rgba(15,23,42,0.08)" }}
                                />
                                <IconButton
                                    size="small"
                                    onClick={() => deleteImage(item.id)}
                                    aria-label={`Remove screenshot ${idx + 1}`}
                                    disabled={isBusy}
                                    sx={{
                                        position: "absolute",
                                        top: -10,
                                        right: -10,
                                        minWidth: 28,
                                        minHeight: 28,
                                        width: 28,
                                        height: 28,
                                        backgroundColor: "#fff",
                                        border: "1px solid rgba(15,23,42,0.12)",
                                        boxShadow: "0 2px 6px rgba(15,23,42,0.15)",
                                        "&:hover": { backgroundColor: "#f1f5f9" },
                                    }}
                                >
                                    <CloseIcon fontSize="small" />
                                </IconButton>
                            </Box>
                        ))}
                    </Paper>
                )}
            </Box>

            {extractionError && (
                <Alert severity="error" onClose={() => setExtractionError("")} sx={{ mt: 2 }}>
                    {extractionError}
                </Alert>
            )}

            <Snackbar
                open={pasteSnackbarOpen}
                autoHideDuration={2000}
                onClose={() => setPasteSnackbarOpen(false)}
                anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
            >
                <Alert severity="success" variant="filled" onClose={() => setPasteSnackbarOpen(false)}>
                    Screenshot pasted.
                </Alert>
            </Snackbar>
        </Box>
    );
}
