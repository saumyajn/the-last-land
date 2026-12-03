import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import FormationTable from "./FormationTable";

jest.mock("firebase/firestore", () => ({
  doc: jest.fn(),
  getDoc: jest.fn(),
  setDoc: jest.fn(),
}));
jest.mock("../../utils/firebase", () => ({ db: {} }));
jest.mock("../Permissions", () => ({
  usePermissionSnackbar: () => ({ showNoPermission: jest.fn() }),
}));

const snapshot = (data) => ({ exists: () => true, data: () => data });

const loadFixture = (label, legacy = false) => {
  const setting = {
    damage_troops: "10000", guards: "100",
    at10: "40", ct10: legacy ? "60" : "30",
    ...(!legacy && { st10: "30" }),
  };
  const formation = {
    Red: {
      avgDamage: 10, count: 2, at10: 1, ct10: 2,
      ...(!legacy && { st10: 3 }),
    },
  };
  const kills = {
    archer: { multiplier: "1" },
    cavalry: { multiplier: "1" },
    ...(!legacy && { siege: { multiplier: "2" } }),
  };

  getDoc.mockImplementation(async ({ collection, id }) => {
    if (collection === "settings" && id === label) return snapshot(setting);
    if (collection === "settings" && id === "thresholds") {
      return snapshot({ thresholds: [{ name: "Red", color: "#ff0000", limit: 0 }] });
    }
    if (collection === "formation" && id === label) return snapshot(formation);
    if (collection === "formation" && id === label.replace("formation", "kills")) return snapshot(kills);
    return { exists: () => false };
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  doc.mockImplementation((_, collection, id) => ({ collection, id }));
  setDoc.mockResolvedValue(undefined);
});

test.each(["tower_formation", "throne_formation"])(
  "%s includes Siege in rows, march size, guard kills, and saved data",
  async (label) => {
    loadFixture(label);
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<FormationTable label={label} isAdmin />);

    const siegeInput = await screen.findByRole("spinbutton", { name: "ST10 for Red" });
    expect(siegeInput).toHaveValue(3);
    expect(screen.getByRole("spinbutton", { name: "Siege guard-kill multiplier" })).toHaveValue(2);
    expect(screen.getByText("6000")).toBeInTheDocument();
    expect(screen.getByText("13000")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Copy Red values" }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Siege-3k-0k-0k-0k"));

    fireEvent.change(siegeInput, { target: { value: "4" } });
    const row = siegeInput.closest("tr");
    expect(within(row).getByText("7")).toBeInTheDocument();
    expect(within(row).getByText("14.00")).toBeInTheDocument();
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      { collection: "formation", id: label },
      expect.objectContaining({ Red: expect.objectContaining({ st10: 4, marchSize: 7, total: "14.00" }) })
    ));

    fireEvent.change(screen.getByRole("spinbutton", { name: "Siege guard-kill multiplier" }), { target: { value: "3" } });
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      { collection: "formation", id: label.replace("formation", "kills") },
      expect.objectContaining({
        siege: expect.objectContaining({ troops: 3000, multiplier: "3", guardsKilled: 9000 }),
        totalGuardKills: 16000,
      })
    ));
  }
);

test("older formations without Siege fields load with zero Siege values", async () => {
  loadFixture("tower_formation", true);
  render(<FormationTable label="tower_formation" isAdmin />);

  expect(await screen.findByRole("spinbutton", { name: "ST10 for Red" })).toHaveValue(0);
  expect(screen.queryByText("NaN")).not.toBeInTheDocument();
  expect(screen.getByText("3")).toBeInTheDocument();
});

test("compact layout keeps every troop and guard-kill input without a wide table", async () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = jest.fn().mockImplementation((query) => ({
    matches: true,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  loadFixture("tower_formation");

  try {
    render(<FormationTable label="tower_formation" isAdmin />);
    const siegeInput = await screen.findByRole("spinbutton", { name: "ST10 for Red" });
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Count for Red" })).toHaveValue(2);
    expect(screen.getByRole("spinbutton", { name: "Siege guard-kill multiplier" })).toHaveValue(2);

    fireEvent.change(siegeInput, { target: { value: "4" } });
    await waitFor(() => expect(setDoc).toHaveBeenCalledWith(
      { collection: "formation", id: "tower_formation" },
      expect.objectContaining({ Red: expect.objectContaining({ st10: 4, marchSize: 7 }) })
    ));
  } finally {
    window.matchMedia = previousMatchMedia;
  }
});

test("reports a failed formation row save", async () => {
  loadFixture("tower_formation");
  setDoc.mockRejectedValueOnce(new Error("Firestore unavailable"));
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(<FormationTable label="tower_formation" isAdmin />);
    const siegeInput = await screen.findByRole("spinbutton", { name: "ST10 for Red" });
    fireEvent.change(siegeInput, { target: { value: "4" } });
    expect(await screen.findByText("Formation rows could not be saved. Change a value to retry.")).toBeInTheDocument();
  } finally {
    consoleError.mockRestore();
  }
});
