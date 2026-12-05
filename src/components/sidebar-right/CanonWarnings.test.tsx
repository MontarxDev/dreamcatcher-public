/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CanonWarnings } from "@/components/sidebar-right/CanonWarnings";
import type { HistoryCard } from "@/domain/history/types";
import type { DocumentNode } from "@/domain/projects/types";
import { useProjectStore } from "@/stores/projectStore";

afterEach(cleanup);

const doc = (id: string, sortOrder: number, body: string) =>
  ({ id, projectId: "p", kind: "document", title: id, body, sortOrder, deletedAt: null }) as unknown as DocumentNode;

const card = (content: string): HistoryCard => ({
  id: "c",
  projectId: "p",
  tool: "expand",
  label: "Expand",
  promptSummary: "",
  content,
  status: "complete",
  chiclets: [],
  removedChicletIds: [],
  createdAt: "2026-01-01T00:00:00Z",
  sourceDocumentId: "ch1",
  beforeSnippet: "Tom stood at the edge of the field.",
});

describe("CanonWarnings on a finished card (Harvest)", () => {
  it("shows a flag when the suggestion dresses Tom in golden robes", () => {
    useProjectStore.setState({
      documents: [
        doc("ch1", 1, "<p>Tom stood at the edge of the field.</p><p>They handed him a folded speedo.</p>"),
        doc("ch2", 2, "<p>The flood came back at night.</p>"),
      ],
    });
    render(<CanonWarnings card={card("Tom stood at the edge of the field in his golden robes.")} />);
    expect(screen.getByTestId("canon-warning").textContent).toMatch(/robes.*speedo/s);
  });

  it("stays quiet when nothing contradicts", () => {
    render(<CanonWarnings card={card("Tom stood at the field's edge, the speedo cold against his skin.")} />);
    expect(screen.queryByTestId("canon-warning")).toBeNull();
  });
});
