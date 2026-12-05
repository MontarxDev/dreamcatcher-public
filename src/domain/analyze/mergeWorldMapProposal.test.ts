import { describe, expect, it } from "vitest";
import {
  mergeWorldMapProposal,
  mergeWorldMapProposalDetailed,
} from "@/domain/analyze/mergeWorldMapProposal";
import { emptyProjectWorldMap } from "@/domain/worldmap/types";

describe("mergeWorldMapProposal", () => {
  it("syncs locations and adds edges when both endpoints exist", () => {
    const locations = [
      { id: "l1", name: "London", notes: "" },
      { id: "l2", name: "Paris", notes: "" },
    ];
    const map = mergeWorldMapProposal(emptyProjectWorldMap(), locations, [
      {
        proposalId: "e",
        kind: "mapEdge",
        title: "London → Paris",
        summary: "road",
        action: "create",
        selected: true,
        payload: {
          fromName: "London",
          toName: "Paris",
          kind: "road",
          label: "train",
        },
      },
    ]);
    expect(map.nodes).toHaveLength(2);
    expect(map.edges).toHaveLength(1);
    expect(map.edges[0].label).toBe("train");
  });

  it("does NOT silently add Bible locations for missing endpoints", () => {
    const locations = [{ id: "l1", name: "London", notes: "" }];
    const result = mergeWorldMapProposalDetailed(
      emptyProjectWorldMap(),
      locations,
      [
        {
          proposalId: "e",
          kind: "mapEdge",
          title: "London → Paris",
          summary: "road",
          action: "create",
          selected: true,
          payload: {
            fromName: "London",
            toName: "Paris",
            kind: "road",
            label: "",
          },
        },
      ],
    );
    expect(result.addedLocations).toEqual([]);
    expect(result.skippedEdges).toBe(1);
    expect(result.map.edges).toHaveLength(0);
    // Bible locations list must not grow
    expect(locations).toHaveLength(1);
  });

  it("adds edge after location exists (user selected location proposal)", () => {
    const locations = [
      { id: "l1", name: "London", notes: "" },
      { id: "l2", name: "Paris", notes: "(from Analyze map edge/journey)" },
    ];
    const result = mergeWorldMapProposalDetailed(
      emptyProjectWorldMap(),
      locations,
      [
        {
          proposalId: "e",
          kind: "mapEdge",
          title: "London → Paris",
          summary: "road",
          action: "create",
          selected: true,
          payload: {
            fromName: "London",
            toName: "Paris",
            kind: "road",
            label: "",
          },
        },
      ],
    );
    expect(result.addedLocations).toEqual([]);
    expect(result.skippedEdges).toBe(0);
    expect(result.map.edges).toHaveLength(1);
  });
});
