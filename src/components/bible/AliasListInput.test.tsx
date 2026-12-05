/** @vitest-environment happy-dom */
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AliasListInput, parseAliasList } from "@/components/bible/AliasListInput";

afterEach(() => cleanup());

function Harness({ initial = [] as string[] }) {
  const [value, setValue] = useState<string[]>(initial);
  return (
    <>
      <AliasListInput aria-label="Aliases" value={value} onChange={setValue} />
      <output data-testid="out">{JSON.stringify(value)}</output>
    </>
  );
}

describe("AliasListInput", () => {
  it("parses comma-separated aliases (trimmed, blanks and duplicates dropped)", () => {
    expect(parseAliasList(" Mara , ,mara, Voss ")).toEqual(["Mara", "Voss"]);
  });

  it("lets the user type a comma and a second alias (draft text is kept)", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Aliases") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Mara," } });
    expect(input.value).toBe("Mara,");
    fireEvent.change(input, { target: { value: "Mara, " } });
    expect(input.value).toBe("Mara, ");
    fireEvent.change(input, { target: { value: "Mara, Bob" } });
    expect(input.value).toBe("Mara, Bob");
    expect(screen.getByTestId("out").textContent).toBe('["Mara","Bob"]');
  });

  it("normalizes the text on blur and follows external value changes", () => {
    const { rerender } = render(
      <AliasListInput aria-label="Aliases" value={["A"]} onChange={() => {}} />,
    );
    const input = screen.getByLabelText("Aliases") as HTMLInputElement;
    expect(input.value).toBe("A");
    rerender(<AliasListInput aria-label="Aliases" value={["A", "B"]} onChange={() => {}} />);
    expect(input.value).toBe("A, B");
    fireEvent.change(input, { target: { value: "A, B, " } });
    fireEvent.blur(input);
    expect(input.value).toBe("A, B");
  });
});
