import { describe, expect, it } from "vitest";
import { defaultQueueConfig } from "../config/queueAlgorithmConfig";
import { allocateAvailableCourts } from "../queue/allocateAvailableCourts";
import {
  selectNextPlayerGroups,
  selectNextPlayerIds
} from "../queue/selectNextPlayers";
import { court, sessionPlayer } from "./testFactories";

const now = "2026-08-19T08:20:00.000Z";

describe("queue selection", () => {
  it("selects the first four players when eight are waiting", () => {
    const players = Array.from({ length: 8 }, (_, index) =>
      sessionPlayer(`p${index + 1}`, {
        queueOrder: index + 1,
        queueJoinedAt: `2026-08-19T08:0${index}:00.000Z`
      })
    );

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4"
    ]);
  });

  it("does not immediately select a just-finished player when enough rested players are waiting", () => {
    const players = [
      sessionPlayer("p1", { consecutiveGames: 1, queueOrder: 1 }),
      sessionPlayer("p2", { queueOrder: 2 }),
      sessionPlayer("p3", { queueOrder: 3 }),
      sessionPlayer("p4", { queueOrder: 4 }),
      sessionPlayer("p5", { queueOrder: 5 })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p2",
      "p3",
      "p4",
      "p5"
    ]);
  });

  it("allows consecutive games when only four players exist", () => {
    const players = [
      sessionPlayer("p1", { consecutiveGames: 1 }),
      sessionPlayer("p2", { consecutiveGames: 1 }),
      sessionPlayer("p3", { consecutiveGames: 1 }),
      sessionPlayer("p4", { consecutiveGames: 1 })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4"
    ]);
  });

  it("prioritizes a late zero-game player for their first game", () => {
    const players = [
      sessionPlayer("p1", { gamesPlayed: 5, queueOrder: 1, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 5, queueOrder: 2, queueJoinedAt: "2026-08-19T08:01:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 5, queueOrder: 3, queueJoinedAt: "2026-08-19T08:02:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 5, queueOrder: 4, queueJoinedAt: "2026-08-19T08:03:00.000Z" }),
      sessionPlayer("late", { gamesPlayed: 0, queueOrder: 5, queueJoinedAt: "2026-08-19T08:19:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "late",
      "p1",
      "p2",
      "p3"
    ]);
  });

  it("handles multiple zero-game players in FIFO order", () => {
    const players = [
      sessionPlayer("p1", { gamesPlayed: 6, queueOrder: 1, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("newer", { gamesPlayed: 0, queueOrder: 5, queueJoinedAt: "2026-08-19T08:18:00.000Z" }),
      sessionPlayer("newest", { gamesPlayed: 0, queueOrder: 6, queueJoinedAt: "2026-08-19T08:19:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 6, queueOrder: 2, queueJoinedAt: "2026-08-19T08:01:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 6, queueOrder: 3, queueJoinedAt: "2026-08-19T08:02:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "newer",
      "newest",
      "p1",
      "p2"
    ]);
  });

  it("honors manual queue order among zero-game players", () => {
    const players = [
      sessionPlayer("newer", { gamesPlayed: 0, queueOrder: 1, queueJoinedAt: "2026-08-19T08:19:00.000Z" }),
      sessionPlayer("older", { gamesPlayed: 0, queueOrder: 2, queueJoinedAt: "2026-08-19T08:18:00.000Z" }),
      sessionPlayer("p1", { gamesPlayed: 3, queueOrder: 3, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 3, queueOrder: 4, queueJoinedAt: "2026-08-19T08:01:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "newer",
      "older",
      "p1",
      "p2"
    ]);
  });

  it("removes first-game priority after that player completes a match", () => {
    const players = [
      sessionPlayer("p1", { gamesPlayed: 5, queueOrder: 1, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 5, queueOrder: 2, queueJoinedAt: "2026-08-19T08:01:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 5, queueOrder: 3, queueJoinedAt: "2026-08-19T08:02:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 5, queueOrder: 4, queueJoinedAt: "2026-08-19T08:03:00.000Z" }),
      sessionPlayer("late", { gamesPlayed: 1, queueOrder: 5, queueJoinedAt: "2026-08-19T08:19:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4"
    ]);
  });

  it("does not starve a player who has sat out multiple rotations", () => {
    const players = [
      sessionPlayer("p1", { gamesPlayed: 4, queueOrder: 1, queueJoinedAt: "2026-08-19T08:08:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 4, queueOrder: 2, queueJoinedAt: "2026-08-19T08:09:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 4, queueOrder: 3, queueJoinedAt: "2026-08-19T08:10:00.000Z" }),
      sessionPlayer("starved", { gamesPlayed: 4, gamesSatOut: 2, queueOrder: 4, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("late", { gamesPlayed: 0, queueOrder: 5, queueJoinedAt: "2026-08-19T08:19:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toContain("starved");
    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)[0]).toBe("starved");
  });

  it("uses fewer games only after current wait and rest are balanced", () => {
    const players = [
      sessionPlayer("busy", { gamesPlayed: 8, queueOrder: 1, queueJoinedAt: "2026-08-19T08:10:00.000Z" }),
      sessionPlayer("fresh", { gamesPlayed: 4, queueOrder: 2, queueJoinedAt: "2026-08-19T08:11:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 8, queueOrder: 3, queueJoinedAt: "2026-08-19T08:12:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 8, queueOrder: 4, queueJoinedAt: "2026-08-19T08:13:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)[0]).toBe("busy");
  });

  it("prefers players who have not played recently when other factors are tied", () => {
    const players = [
      sessionPlayer("rested", {
        gamesPlayed: 4,
        lastPlayedAt: "2026-08-19T08:00:00.000Z",
        queueOrder: 1,
        queueJoinedAt: "2026-08-19T08:10:00.000Z"
      }),
      sessionPlayer("recent", {
        gamesPlayed: 4,
        lastPlayedAt: "2026-08-19T08:18:00.000Z",
        queueOrder: 2,
        queueJoinedAt: "2026-08-19T08:10:00.000Z"
      }),
      sessionPlayer("p3", { gamesPlayed: 4, queueOrder: 3, queueJoinedAt: "2026-08-19T08:10:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 4, queueOrder: 4, queueJoinedAt: "2026-08-19T08:10:00.000Z" })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)[0]).toBe("rested");
  });

  it("builds fair Shuffle Players options from the waiting pool", () => {
    const players = [
      sessionPlayer("p1", { gamesPlayed: 3, queueOrder: 1, queueJoinedAt: "2026-08-19T08:00:00.000Z" }),
      sessionPlayer("p2", { gamesPlayed: 3, queueOrder: 2, queueJoinedAt: "2026-08-19T08:01:00.000Z" }),
      sessionPlayer("p3", { gamesPlayed: 3, queueOrder: 3, queueJoinedAt: "2026-08-19T08:02:00.000Z" }),
      sessionPlayer("p4", { gamesPlayed: 3, queueOrder: 4, queueJoinedAt: "2026-08-19T08:03:00.000Z" }),
      sessionPlayer("p5", { gamesPlayed: 2, queueOrder: 5, queueJoinedAt: "2026-08-19T08:04:00.000Z" }),
      sessionPlayer("recent", {
        gamesPlayed: 3,
        consecutiveGames: 1,
        queueOrder: 6,
        queueJoinedAt: "2026-08-19T08:05:00.000Z"
      })
    ];

    const groups = selectNextPlayerGroups(players, now, "FAIR_ROTATION", defaultQueueConfig, 4, 3)
      .map((group) => group.map((selected) => selected.sessionPlayer.playerId));

    expect(groups[0]).toEqual(["p1", "p2", "p3", "p4"]);
    expect(groups[1]).toContain("p5");
    expect(groups.flat()).not.toContain("recent");
  });

  it("keeps a zero-game player in every Shuffle Players option until they play", () => {
    const players = [
      sessionPlayer("champ", { gamesPlayed: 0, queueOrder: 1, queueJoinedAt: "2026-08-19T08:18:00.000Z" }),
      sessionPlayer("jumar", { gamesPlayed: 1, queueOrder: 2, queueJoinedAt: "2026-08-19T08:14:00.000Z" }),
      sessionPlayer("rhea", { gamesPlayed: 1, queueOrder: 3, queueJoinedAt: "2026-08-19T08:14:00.000Z" }),
      sessionPlayer("hannah", { gamesPlayed: 1, queueOrder: 4, queueJoinedAt: "2026-08-19T08:14:00.000Z" }),
      sessionPlayer("aaron", { gamesPlayed: 1, queueOrder: 5, queueJoinedAt: "2026-08-19T08:15:00.000Z" }),
      sessionPlayer("gab", { gamesPlayed: 1, queueOrder: 6, queueJoinedAt: "2026-08-19T08:15:00.000Z" }),
      sessionPlayer("melrose", { gamesPlayed: 1, queueOrder: 7, queueJoinedAt: "2026-08-19T08:15:00.000Z" }),
      sessionPlayer("sarah", { gamesPlayed: 1, queueOrder: 8, queueJoinedAt: "2026-08-19T08:15:00.000Z" }),
      sessionPlayer("lj", { gamesPlayed: 1, queueOrder: 9, queueJoinedAt: "2026-08-19T08:16:00.000Z" })
    ];

    const groups = selectNextPlayerGroups(
      players,
      now,
      "FAIR_ROTATION",
      defaultQueueConfig,
      4,
      12
    );

    expect(groups.length).toBeGreaterThan(1);
    expect(
      groups.every((group) =>
        group.some((selected) => selected.sessionPlayer.playerId === "champ")
      )
    ).toBe(true);
  });

  it("allocates eight players fairly when two courts are free", () => {
    const players = Array.from({ length: 12 }, (_, index) =>
      sessionPlayer(`p${index + 1}`, {
        queueOrder: index + 1,
        queueJoinedAt: `2026-08-19T08:${String(index).padStart(2, "0")}:00.000Z`
      })
    );

    const allocations = allocateAvailableCourts(
      [court("court_1", 1), court("court_2", 2)],
      players,
      now,
      "FAIR_ROTATION",
      defaultQueueConfig
    );

    expect(allocations.flatMap((allocation) => allocation.selectedPlayers.map((item) => item.sessionPlayer.playerId))).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
      "p6",
      "p7",
      "p8"
    ]);
  });

  it("uses a shuffled waiting group as the first court allocation", () => {
    const players = Array.from({ length: 8 }, (_, index) =>
      sessionPlayer(`p${index + 1}`, {
        queueOrder: index + 1,
        queueJoinedAt: `2026-08-19T08:0${index}:00.000Z`
      })
    );

    const allocations = allocateAvailableCourts(
      [court("court_1", 1), court("court_2", 2)],
      players,
      now,
      "FAIR_ROTATION",
      defaultQueueConfig,
      ["p1", "p2", "p3", "p5"]
    );

    expect(allocations.map((allocation) => allocation.selectedPlayers.map((item) => item.sessionPlayer.playerId))).toEqual([
      ["p1", "p2", "p3", "p5"],
      ["p4", "p6", "p7", "p8"]
    ]);
  });

  it("never selects paused or left-session players", () => {
    const players = [
      sessionPlayer("p1", { status: "PAUSED" }),
      sessionPlayer("p2", { status: "LEFT_SESSION" }),
      sessionPlayer("p3", { queueOrder: 3 }),
      sessionPlayer("p4", { queueOrder: 4 }),
      sessionPlayer("p5", { queueOrder: 5 }),
      sessionPlayer("p6", { queueOrder: 6 })
    ];

    expect(selectNextPlayerIds(players, now, "FAIR_ROTATION", defaultQueueConfig)).toEqual([
      "p3",
      "p4",
      "p5",
      "p6"
    ]);
  });
});
