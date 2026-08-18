export type QueueMode =
  | "FAIR_ROTATION"
  | "PURE_FIFO"
  | "SOCIAL_MIX"
  | "BALANCED_TEAMS";

export type PlayerStatus =
  | "WAITING"
  | "PLAYING"
  | "RESTING"
  | "PAUSED"
  | "LEFT_SESSION";

export type Winner = "TEAM_A" | "TEAM_B";
export type ThemePreference = "system" | "light" | "dark";

export interface Player {
  id: string;
  name: string;
  nickname?: string;
  skillRating?: number;
  color: string;
  createdAt: string;
}

export interface Session {
  id: string;
  name: string;
  courtCount: number;
  queueMode: QueueMode;
  startedAt: string;
  endedAt?: string;
  manualQueueOverrideAt?: string;
}

export interface SessionPlayer {
  playerId: string;
  sessionId: string;
  status: PlayerStatus;
  joinedAt: string;
  queueJoinedAt?: string;
  queueOrder: number;
  gamesPlayed: number;
  rankedGames: number;
  wins: number;
  losses: number;
  consecutiveGames: number;
  gamesSatOut: number;
  totalWaitingMilliseconds: number;
  totalPlayMilliseconds: number;
  lastPlayedAt?: string;
  pausedAt?: string;
  leftAt?: string;
}

export interface Court {
  id: string;
  sessionId: string;
  courtNumber: number;
  activeMatchId?: string;
  availableSince: string;
}

export interface Match {
  id: string;
  sessionId: string;
  courtId: string;
  courtNumber: number;
  teamA: [string, string];
  teamB: [string, string];
  winner?: Winner;
  startedAt: string;
  completedAt?: string;
  durationMilliseconds?: number;
  resultRecorded: boolean;
  queueOrderAtSelection: string[];
  manuallyEdited?: boolean;
}

export interface Settings {
  theme: ThemePreference;
  minimumRankedGames: number;
  recordWinners: boolean;
  minimumRestMinutes: number;
  partnerVarietyStrength: "normal" | "strong";
  skillBalancing: boolean;
  developerMode: boolean;
}

export interface AppData {
  version: number;
  players: Player[];
  sessions: Session[];
  sessionPlayers: SessionPlayer[];
  courts: Court[];
  matches: Match[];
  settings: Settings;
  lastUndoSnapshot?: UndoSnapshot;
  updatedAt: string;
}

export interface UndoSnapshot {
  label: string;
  createdAt: string;
  data: Omit<AppData, "lastUndoSnapshot">;
}

export interface PlayerStats {
  playerId: string;
  gamesPlayed: number;
  rankedGames: number;
  wins: number;
  losses: number;
  winPercentage?: number;
  winLossDifference: number;
  rankingScore: number;
  rank?: number;
  isRanked: boolean;
  gamesNeededForRank: number;
  averageWaitMilliseconds: number;
  totalWaitingMilliseconds: number;
  totalPlayMilliseconds: number;
  averageMatchDurationMilliseconds: number;
  currentWinningStreak: number;
  bestWinningStreak: number;
  currentLosingStreak: number;
  differentPartners: number;
  mostFrequentPartnerId?: string;
  mostSuccessfulPartnerId?: string;
}

export interface LeaderboardEntry {
  player: Player;
  stats: PlayerStats;
}
