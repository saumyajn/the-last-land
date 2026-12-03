import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import DataTable from "./DataTable";
import { getDoc, setDoc } from "firebase/firestore";

jest.mock("firebase/firestore", () => ({
  doc: jest.fn(),
  setDoc: jest.fn(),
  getDoc: jest.fn(),
  deleteDoc: jest.fn(),
}));
jest.mock("../../utils/firebase", () => ({ db: {} }));
jest.mock("../Permissions", () => ({
  usePermissionSnackbar: () => ({ showNoPermission: jest.fn() }),
}));
jest.mock("./DamageCharts", () => () => null);

test("shows and saves an independent multiplier for each player", async () => {
  getDoc.mockResolvedValue({ exists: () => false });
  const onUpdate = jest.fn().mockResolvedValue(true);

  render(
    <DataTable
      tableData={{ Alice: {}, Bob: { Multiplier: 3 } }}
      desiredKeys={[]}
      onUpdate={onUpdate}
      onDelete={jest.fn()}
      isAdmin
      statWeights={{}}
      setStatWeights={jest.fn()}
    />
  );

  const aliceInput = await screen.findByRole("spinbutton", { name: "Multiplier for Alice" });
  const bobInput = screen.getByRole("spinbutton", { name: "Multiplier for Bob" });
  const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
  expect(headers.indexOf("Multiplier")).toBe(headers.indexOf("Lethal Hit Rate") + 1);
  expect(aliceInput).toHaveValue(1);
  expect(bobInput).toHaveValue(3);

  fireEvent.change(aliceInput, { target: { value: "2.5" } });
  fireEvent.blur(aliceInput);

  await waitFor(() => expect(onUpdate).toHaveBeenCalledWith(
    "Alice",
    expect.objectContaining({ Multiplier: 2.5 })
  ));
  expect(aliceInput).toHaveValue(2.5);
  expect(bobInput).toHaveValue(3);
});

test("reports when recalculated player records fail to save", async () => {
  getDoc.mockResolvedValue({ exists: () => false });
  setDoc.mockResolvedValue(undefined);
  const onUpdate = jest.fn().mockResolvedValue(false);
  const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

  try {
    render(
      <DataTable
        tableData={{ Alice: {} }}
        desiredKeys={[]}
        onUpdate={onUpdate}
        onDelete={jest.fn()}
        isAdmin
        statWeights={{}}
        setStatWeights={jest.fn()}
      />
    );

    fireEvent.click(await screen.findByRole("button", { name: "Configuration Settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByText("Settings or recalculated player stats could not be saved. Please try again.")).toBeInTheDocument();
  } finally {
    consoleError.mockRestore();
  }
});
