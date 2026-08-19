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

export type TournamentStatus = "SETUP" | "ACTIVE" | "COMPLETED";
export type TournamentBracket = "A" | "B";
export type TournamentStage = "ROUND_ROBIN" | "SEMIFINAL" | "CHAMPIONSHIP";
export type TournamentMatchStatus = "PENDING" | "READY" | "PLAYING" | "COMPLETED";
export type TournamentMatchCode =
  | "A-RR1"
  | "A-RR2"
  | "A-RR3"
  | "A-RR4"
  | "A-RR5"
  | "A-RR6"
  | "B-RR1"
  | "B-RR2"
  | "B-RR3"
  | "B-RR4"
  | "B-RR5"
  | "B-RR6"
  | "SF1"
  | "SF2"
  | "CHAMPIONSHIP";

export interface TournamentParticipant {
  playerId?: string;
  name: string;
}

export interface TournamentTeam {
  id: string;
  bracket: TournamentBracket;
  player1: TournamentParticipant;
  player2: TournamentParticipant;
}

export interface TournamentMatch {
  id: string;
  code: TournamentMatchCode;
  label: string;
  stage: TournamentStage;
  bracket?: TournamentBracket;
  order: number;
  team1Id?: string;
  team2Id?: string;
  team1Score?: number;
  team2Score?: number;
  winnerTeamId?: string;
  status: TournamentMatchStatus;
  scheduledOrder?: number;
  startedAt?: string;
  completedAt?: string;
  score?: string;
  nextMatchCode?: TournamentMatchCode;
  nextMatchSlot?: "team1Id" | "team2Id";
}

export interface TournamentTeamStanding {
  teamId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDifferential: number;
  rank?: number;
  qualified?: boolean;
  tieBreakNote?: string;
  drawGroupKey?: string;
}

export interface Tournament {
  id: string;
  name: string;
  status: TournamentStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  bracketA: TournamentTeam[];
  bracketB: TournamentTeam[];
  matches: TournamentMatch[];
  championTeamId?: string;
  countResultsInRankings: boolean;
  tieBreakDraws?: Record<string, string[]>;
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
  tournaments: Tournament[];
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
