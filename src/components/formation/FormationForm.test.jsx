import React, { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import FormationForm from "./FormationForm";

jest.mock("firebase/firestore", () => ({
  doc: jest.fn(),
  getDoc: jest.fn(),
  setDoc: jest.fn(),
}));
jest.mock("../../utils/firebase", () => ({ db: {} }));
jest.mock("../Permissions", () => ({
  usePermissionSnackbar: () => ({ showNoPermission: jest.fn() }),
}));

const initialState = {
  total: "", guards: "", damage_troops: "",
  at10: "", at9: "", at8: "", at7: "",
  ct10: "", ct9: "", ct8: "", ct7: "",
  st10: "", st9: "", st8: "", st7: "",
};

function FormHarness({ label }) {
  const [formState, setFormState] = useState(initialState);
  return <FormationForm label={label} formState={formState} setFormState={setFormState} isAdmin />;
}

beforeEach(() => {
  jest.clearAllMocks();
  doc.mockImplementation((_, collection, id) => ({ collection, id }));
  getDoc.mockResolvedValue({
    exists: () => true,
    data: () => ({ total: "10000", guards: "2000", at10: "50", ct10: "50" }),
  });
  setDoc.mockResolvedValue(undefined);
});

test.each(["Tower Formation", "Throne Formation"])(
  "%s keeps old settings and saves editable Siege percentages",
  async (label) => {
    render(<FormHarness label={label} />);
    await waitFor(() => expect(screen.getByLabelText("T10 Archers")).toHaveValue("50"));
    expect(screen.getByLabelText("T10 Siege")).toHaveValue("");
    expect(screen.getByText("Total: 100.0%")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("T10 Siege"), { target: { value: "12.5" } });
    expect(screen.getByText("Total: 112.5%")).toBeInTheDocument();
    expect(screen.getByText(/Siege 12\.5%/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      { collection: "settings", id: label.startsWith("Tower") ? "tower_formation" : "throne_formation" },
      expect.objectContaining({ ct10: "50", st10: "12.5", st9: "", st8: "", st7: "" })
    ));
  }
);

test("reports a failed formation settings save", async () => {
  setDoc.mockRejectedValueOnce(new Error("Firestore unavailable"));
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(<FormHarness label="Tower Formation" />);
    await waitFor(() => expect(screen.getByLabelText("T10 Archers")).toHaveValue("50"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Formation settings could not be saved. Please try again.")).toBeInTheDocument();
  } finally {
    consoleError.mockRestore();
  }
});
