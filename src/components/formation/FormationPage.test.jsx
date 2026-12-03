import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { doc, getDoc, getDocs } from "firebase/firestore";
import FormationPage from "./FormationPage";
import { AuthContext } from "../../utils/authContext";

jest.mock("firebase/firestore", () => ({
  collection: jest.fn(),
  doc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
}));
jest.mock("../../utils/firebase", () => ({ db: {} }));
jest.mock("./FormationForm", () => () => null);
jest.mock("./FormationTable", () => () => null);

test("shows a separate Siege group without changing the saved Average Damage group", async () => {
  doc.mockReturnValue({});
  getDoc.mockResolvedValue({
    exists: () => true,
    data: () => ({ thresholds: [{ name: "Red", color: "#ff0000", limit: 0 }] }),
  });
  getDocs.mockResolvedValue({
    forEach: (callback) => [
      { id: "Alice", data: () => ({ "Final Archer Damage": "10", "Final Cavalry Damage": "20", "Final Siege Damage": "40", "Average Damage": "15" }) },
      { id: "Bob", data: () => ({ "Final Archer Damage": "30", "Final Cavalry Damage": "40", "Final Siege Damage": "60", "Average Damage": "35" }) },
    ].forEach(callback),
  });

  render(
    <AuthContext.Provider value={{ isAdmin: true }}>
      <FormationPage />
    </AuthContext.Provider>
  );

  fireEvent.click(await screen.findByText("Final Siege Damage"));
  expect(screen.getByText("RED - Avg Damage: 50")).toBeInTheDocument();

  fireEvent.click(screen.getByText("Average Damage"));
  expect(screen.getByText("RED - Avg Damage: 25")).toBeInTheDocument();
});
