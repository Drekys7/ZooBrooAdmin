import { describe, expect, it } from "vitest";
import { loadErrorText } from "../store/editorStore";

describe("loadErrorText", () => {
  it("explains a refused first set-up of a new zoo instead of showing the refused upload", () => {
    const text = loadErrorText(new Error("Hochladen von „paw.png“ nicht erlaubt: Ihre Rolle in diesem Zoo erlaubt diese Änderung nicht."), true);
    expect(text).toContain("noch nicht eingerichtet");
    expect(text).toContain("Einladung");
    expect(text).not.toContain("paw.png");
  });

  it("keeps the technical reason for other failures", () => {
    expect(loadErrorText(new Error("Keine Verbindung zu Firebase."), false)).toBe("Fehler beim Laden: Keine Verbindung zu Firebase.");
    expect(loadErrorText(new Error("Keine Verbindung zu Firebase."), true)).toContain("Keine Verbindung zu Firebase.");
  });
});
