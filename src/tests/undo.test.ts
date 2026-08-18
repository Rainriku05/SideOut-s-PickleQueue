import { describe, expect, it } from "vitest";
import { restoreUndo, withUndo } from "../services/undo";
import { appData, completedMatch, player, sessionPlayer } from "./testFactories";

describe("undo snapshots", () => {
  it("restores player statistics and match history after a completed match change", () => {
    const before = appData({
      players: [player("a"), player("b"), player("c"), player("d")],
      sessionPlayers: [
        sessionPlayer("a"),
        sessionPlayer("b"),
        sessionPlayer("c"),
        sessionPlayer("d")
      ],
      matches: []
    });

    const after = withUndo(before, "Match finished", {
      ...before,
      sessionPlayers: before.sessionPlayers.map((item) => ({
        ...item,
        gamesPlayed: item.gamesPlayed + 1,
        rankedGames: item.rankedGames + 1
      })),
      matches: [completedMatch("m1", ["a", "b"], ["c", "d"], "TEAM_A")]
    });

    const restored = restoreUndo(after);

    expect(restored.matches).toEqual(before.matches);
    expect(restored.sessionPlayers).toEqual(before.sessionPlayers);
    expect(restored.lastUndoSnapshot).toBeUndefined();
  });
});
