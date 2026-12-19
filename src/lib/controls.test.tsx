// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NumberStepper } from "./NumberStepper";
import { OptionGrid, rowNeighbor } from "./OptionGrid";
import { SegmentedControl } from "./SegmentedControl";
import { snapToStep, stepValue } from "./stepValue";
import { ToggleSwitch } from "./ToggleSwitch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = (el: React.ReactElement) => act(() => root.render(el));
const q = <T extends Element>(selector: string) => host.querySelector<T>(selector)!;
const click = (el: Element) => act(() => (el as HTMLElement).click());
const press = (el: Element, key: string) =>
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

describe("stepValue", () => {
  const range = { min: 1, max: 2.4, step: 0.1 };
  it("steps without floating-point leftovers", () => {
    expect(stepValue(1.5, 1, range)).toBe(1.6);
    expect(stepValue(1.6, -1, range)).toBe(1.5);
    expect(stepValue(0.7, 1, { min: 0, max: 2, step: 0.1 })).toBe(0.8);
  });
  it("stays within the range and on the step grid", () => {
    expect(stepValue(2.4, 1, range)).toBe(2.4);
    expect(stepValue(1, -1, range)).toBe(1);
    expect(snapToStep(1.53, range)).toBe(1.5);
    expect(snapToStep(9, range)).toBe(2.4);
    expect(snapToStep(Number.NaN, range)).toBe(1);
    expect(snapToStep(0.6, { min: 0, max: 2, step: 0.25 })).toBe(0.5);
  });
});

function Stepper({ initial }: { initial: number }) {
  const [v, setV] = useState(initial);
  return <NumberStepper label="Ukuran font" value={v} min={12} max={36} step={1} onChange={setV} format={(n) => `${n} px`} />;
}

describe("NumberStepper", () => {
  const minus = () => q<HTMLButtonElement>('button[aria-label="Kurangi ukuran font"]');
  const plus = () => q<HTMLButtonElement>('button[aria-label="Tambah ukuran font"]');
  const slider = () => q<HTMLInputElement>('input[type="range"]');

  it("keeps the buttons and the slider in sync", () => {
    render(<Stepper initial={18} />);
    expect(slider().getAttribute("aria-label")).toBe("Ukuran font");
    click(plus());
    expect(slider().value).toBe("19");
    expect(slider().getAttribute("aria-valuetext")).toBe("19 px");
    act(() => {
      const input = slider();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "30");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(q("output").textContent).toBe("30 px");
    click(minus());
    expect(slider().value).toBe("29");
  });

  it("disables a button at its limit", () => {
    render(<Stepper initial={36} />);
    expect(plus().disabled).toBe(true);
    expect(minus().disabled).toBe(false);
    render(<Stepper key="min" initial={12} />);
    expect(minus().disabled).toBe(true);
    expect(plus().disabled).toBe(false);
  });
});

describe("ToggleSwitch", () => {
  function Toggle() {
    const [on, setOn] = useState(true);
    return <ToggleSwitch label="Pemenggalan kata" checked={on} onChange={setOn} />;
  }
  it("is a labelled switch that the button or its label toggles", () => {
    render(<Toggle />);
    const sw = q<HTMLButtonElement>('[role="switch"]');
    expect(sw.getAttribute("aria-label")).toBe("Pemenggalan kata");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    click(sw);
    expect(sw.getAttribute("aria-checked")).toBe("false");
    click(q("label span"));
    expect(sw.getAttribute("aria-checked")).toBe("true");
  });
});

describe("SegmentedControl", () => {
  function Segments() {
    const [v, setV] = useState<"a" | "b" | "c">("a");
    const options = [
      { value: "a", label: "Terang" },
      { value: "b", label: "Gelap" },
      { value: "c", label: "Sepia" },
    ] as const;
    return <SegmentedControl<"a" | "b" | "c"> label="Tema" options={options} value={v} onChange={setV} fullWidth />;
  }
  it("is a radio group moved with the arrow keys", () => {
    render(<Segments />);
    expect(q('[role="radiogroup"]').getAttribute("aria-label")).toBe("Tema");
    press(q('[aria-checked="true"]'), "ArrowRight");
    expect(q('[aria-checked="true"]').textContent).toBe("Gelap");
    press(q('[aria-checked="true"]'), "ArrowLeft");
    press(q('[aria-checked="true"]'), "ArrowLeft");
    expect(q('[aria-checked="true"]').textContent).toBe("Sepia");
  });
});

describe("OptionGrid", () => {
  const options = [
    { value: "publisher", label: "Bawaan buku", wide: true },
    { value: "a", label: "A" },
    { value: "b", label: "B" },
    { value: "c", label: "C" },
    { value: "d", label: "D" },
    { value: "e", label: "E" },
  ];
  function Grid() {
    const [v, setV] = useState("publisher");
    return <OptionGrid label="Font" options={options} value={v} onChange={setV} />;
  }

  it("moves by row and column around a wide option", () => {
    // Layout: [publisher] / [a b] / [c d] / [e]
    expect(rowNeighbor(options, 2, 0, 1)).toBe(1);
    expect(rowNeighbor(options, 2, 2, -1)).toBe(0);
    expect(rowNeighbor(options, 2, 2, 1)).toBe(4);
    expect(rowNeighbor(options, 2, 4, 1)).toBe(5);
    expect(rowNeighbor(options, 2, 5, 1)).toBe(5);
  });

  it("is a radio group with one tab stop, driven by the keyboard", () => {
    render(<Grid />);
    const checked = () => q<HTMLButtonElement>('[aria-checked="true"]');
    expect(host.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    press(checked(), "ArrowDown");
    expect(checked().textContent).toBe("A");
    press(checked(), "ArrowRight");
    press(checked(), "ArrowDown");
    expect(checked().textContent).toBe("D");
    press(checked(), "End");
    expect(checked().textContent).toBe("E");
    press(checked(), "Home");
    expect(checked().textContent).toBe("Bawaan buku");
    expect(document.activeElement).toBe(checked());
  });
});
