import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import StatsPage from "./StatsPage";
import { AuthContext } from "../../utils/authContext";
import { loadStatsAndWeights, readDocumentData } from "../../utils/firestoreReads";
import { updateDocument } from "../../utils/dbActions";

jest.mock("./ImageUpload", () => ({ onExtract, loading }) => (
  <button disabled={loading} onClick={() => onExtract([{ "Troop Attack": "100" }])}>Extract fixture</button>
));
jest.mock("./DataTable", () => ({ tableData }) => (
  <div data-testid="stats-loaded">{Object.keys(tableData).join(",")}</div>
));
jest.mock("./RawData", () => () => null);
jest.mock("../Permissions", () => ({
  usePermissionSnackbar: () => ({ showNoPermission: jest.fn() }),
}));
jest.mock("../../utils/firestoreReads", () => ({
  loadStatsAndWeights: jest.fn(),
  readDocumentData: jest.fn(),
}));
jest.mock("../../utils/dbActions", () => ({
  updateDocument: jest.fn(),
  deleteDocument: jest.fn(),
}));

test("re-upload keeps an existing multiplier and new players default to 1", async () => {
  loadStatsAndWeights.mockResolvedValue({ stats: { Alice: { Multiplier: 2.5 } }, weights: null });
  readDocumentData.mockResolvedValue(null);
  updateDocument.mockResolvedValue(true);

  render(
    <AuthContext.Provider value={{ isAdmin: true }}>
      <StatsPage />
    </AuthContext.Provider>
  );

  await screen.findByTestId("stats-loaded");
  await waitFor(() => expect(screen.getByRole("button", { name: "Extract fixture" })).toBeEnabled());
  const nameInput = screen.getByLabelText("Enter Name");
  fireEvent.change(nameInput, { target: { value: "Alice" } });
  fireEvent.click(screen.getByRole("button", { name: "Extract fixture" }));
  await waitFor(() => expect(updateDocument).toHaveBeenCalledWith(
    "stats", "Alice", expect.objectContaining({ Multiplier: 2.5 }), true, expect.any(Function)
  ));

  fireEvent.change(nameInput, { target: { value: "New Player" } });
  fireEvent.click(screen.getByRole("button", { name: "Extract fixture" }));
  await waitFor(() => expect(updateDocument).toHaveBeenCalledWith(
    "stats", "New Player", expect.objectContaining({ Multiplier: 1 }), true, expect.any(Function)
  ));
});

test("warns when an extracted player record is not saved", async () => {
  loadStatsAndWeights.mockResolvedValue({ stats: {}, weights: null });
  readDocumentData.mockResolvedValue(null);
  updateDocument.mockResolvedValue(false);
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

  try {
    render(
      <AuthContext.Provider value={{ isAdmin: true }}>
        <StatsPage />
      </AuthContext.Provider>
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Extract fixture" })).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Enter Name"), { target: { value: "New Player" } });
    fireEvent.click(screen.getByRole("button", { name: "Extract fixture" }));
    expect(await screen.findByText("Could not save stats for New Player. Please retry the upload.")).toBeInTheDocument();
  } finally {
    consoleError.mockRestore();
  }
});
