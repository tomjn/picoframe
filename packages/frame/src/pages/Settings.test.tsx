import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import type { FramePlugin, SettingsSection } from "@picoframe/plugin-sdk";
import { FrameProvider, type FrameContextValue } from "../context/frame";
import { PersistentStoreProvider, useSetting } from "../settings/SettingsStoreProvider";
import { memoryStorage } from "../settings/storage";
import { type ComposedSettings, composeSettings } from "../settings/composeSettings";
import { FRAME_APPEARANCE_SETTINGS_ID, settingsPlugin } from "../settings/settingsPlugin";
import Settings from "./Settings";

afterEach(cleanup);

function compose(sections: SettingsSection[]): ComposedSettings {
  const plugin: FramePlugin = { id: "p", version: "0", routes: [], settings: sections };
  return composeSettings([plugin]);
}

function renderAt(settings: ComposedSettings, sectionId: string) {
  return render(
    <MemoryRouter initialEntries={[`/settings/${sectionId}`]}>
      <FrameProvider value={{ settings } as unknown as FrameContextValue}>
        <Routes>
          <Route path="/settings/:sectionId" element={<Settings />} />
        </Routes>
      </FrameProvider>
    </MemoryRouter>,
  );
}

function renderIndex(settings: ComposedSettings) {
  return render(
    <MemoryRouter initialEntries={["/settings"]}>
      <FrameProvider value={{ settings } as unknown as FrameContextValue}>
        <Routes>
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/:sectionId" element={<Settings />} />
        </Routes>
      </FrameProvider>
    </MemoryRouter>,
  );
}

test("section width maps to the content constraint; md stays the default", () => {
  const settings = compose([
    { id: "form", title: "Form Section", Component: () => <div>FORM</div> },
    { id: "dense", title: "Dense Section", width: "full", Component: () => <div>DENSE</div> },
  ]);
  const { container: a } = renderAt(settings, "form");
  expect(a.querySelector(".mx-auto")?.className).toContain("max-w-2xl");
  cleanup();
  const { container: b } = renderAt(settings, "dense");
  expect(b.querySelector(".mx-auto")?.className).toContain("max-w-none");
});

test("the content pane is positioned, so a stray absolute child cannot escape it", () => {
  const settings = compose([{ id: "form", title: "Form Section", Component: () => <div>FORM</div> }]);
  const { container } = renderAt(settings, "form");
  expect(container.querySelector(".overflow-y-auto.p-8")?.className).toContain("relative");
});

test("hides a top-level section whose useVisible returns false from the tree", () => {
  const settings = compose([
    { id: "home", title: "Home", Component: () => <div>HOME PANEL</div> },
    { id: "vis", title: "Visible Section" },
    { id: "hid", title: "Hidden Section", useVisible: () => false },
  ]);
  renderAt(settings, "home");
  expect(screen.getByText("Visible Section")).toBeTruthy();
  expect(screen.queryByText("Hidden Section")).toBeNull();
});

test("flips a section's tree presence live when its backing useSetting changes", () => {
  const settings = compose([
    { id: "home", title: "Home", Component: () => <div>HOME</div> },
    { id: "dev", title: "Dev Section", useVisible: () => useSetting("devMode", false)[0] },
  ]);
  function Toggle() {
    const [on, setOn] = useSetting("devMode", false);
    return (
      <button type="button" onClick={() => setOn(!on)}>
        toggle
      </button>
    );
  }
  render(
    <PersistentStoreProvider storage={memoryStorage()}>
      <MemoryRouter initialEntries={["/settings/home"]}>
        <FrameProvider value={{ settings } as unknown as FrameContextValue}>
          <Toggle />
          <Routes>
            <Route path="/settings/:sectionId" element={<Settings />} />
          </Routes>
        </FrameProvider>
      </MemoryRouter>
    </PersistentStoreProvider>,
  );
  expect(screen.queryByText("Dev Section")).toBeNull();
  fireEvent.click(screen.getByText("toggle"));
  expect(screen.getByText("Dev Section")).toBeTruthy();
  fireEvent.click(screen.getByText("toggle"));
  expect(screen.queryByText("Dev Section")).toBeNull();
});

test("hides a hidden child from its parent category's card grid", () => {
  const settings = compose([
    { id: "cat", title: "Category" },
    { id: "cat.vis", title: "Visible Child", parent: "cat" },
    { id: "cat.hid", title: "Hidden Child", parent: "cat", useVisible: () => false },
  ]);
  renderAt(settings, "cat");
  // Visible child appears in both the tree and the card grid; hidden child in neither.
  expect(screen.getAllByText("Visible Child").length).toBe(2);
  expect(screen.queryByText("Hidden Child")).toBeNull();
});

test("still renders a hidden section when navigated to directly (soft hide)", () => {
  const settings = compose([
    { id: "home", title: "Home" },
    { id: "secret", title: "Secret", useVisible: () => false, Component: () => <div>SECRET BODY</div> },
  ]);
  renderAt(settings, "secret");
  expect(screen.getByText("SECRET BODY")).toBeTruthy();
});

test("/settings skips a hidden first section and lands on the next visible one", () => {
  const settings = compose([
    { id: "a", title: "Appearance", order: 10, useVisible: () => false, Component: () => <div>THEME UI</div> },
    { id: "b", title: "General", order: 100, Component: () => <div>GENERAL UI</div> },
  ]);
  renderIndex(settings);
  expect(screen.getByText("GENERAL UI")).toBeTruthy();
  expect(screen.queryByText("THEME UI")).toBeNull();
});

test("/settings lands on the first section when it is visible", () => {
  const settings = compose([
    { id: "a", title: "Appearance", order: 10, Component: () => <div>THEME UI</div> },
    { id: "b", title: "General", order: 100, Component: () => <div>GENERAL UI</div> },
  ]);
  renderIndex(settings);
  expect(screen.getByText("THEME UI")).toBeTruthy();
});

test("/settings shows the placeholder when every section is hidden", () => {
  const settings = compose([
    { id: "a", title: "Appearance", useVisible: () => false },
    { id: "b", title: "General", useVisible: () => false },
  ]);
  renderIndex(settings);
  expect(screen.getByText("No settings available.")).toBeTruthy();
});

test("an app hides the frame-owned Appearance section end-to-end: absent from tree, /settings skips it", () => {
  const appPlugin: FramePlugin = {
    id: "app.theme-lock",
    version: "0",
    routes: [],
    settings: [
      { id: FRAME_APPEARANCE_SETTINGS_ID, title: "Appearance", useVisible: () => false },
      { id: "app.general", title: "General", Component: () => <div>GENERAL UI</div> },
    ],
  };
  // App plugin composes before settingsPlugin(): it hides frame.appearance while
  // settingsPlugin still fills the section's Component.
  const settings = composeSettings([appPlugin, settingsPlugin()]);
  renderIndex(settings);
  // Redirect skipped the hidden frame-owned Appearance (order 10) and landed on General.
  expect(screen.getByText("GENERAL UI")).toBeTruthy();
  // Appearance is hidden from the tree too (not rendered anywhere).
  expect(screen.queryByText("Appearance")).toBeNull();
});

test("an app replaces the frame-owned Appearance screen with its own Component", () => {
  const appPlugin: FramePlugin = {
    id: "app.appearance",
    version: "0",
    routes: [],
    settings: [{ id: FRAME_APPEARANCE_SETTINGS_ID, title: "Appearance", Component: () => <div>APP APPEARANCE</div> }],
  };
  // The app's section is merged first, so settingsPlugin() cannot fill its Component.
  renderAt(composeSettings([appPlugin, settingsPlugin()]), FRAME_APPEARANCE_SETTINGS_ID);
  expect(screen.getByText("APP APPEARANCE")).toBeTruthy();
});
