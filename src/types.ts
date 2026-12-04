/** Whether you've found every elf hat on this browser. */
export type ElfHatReward = {
    isClaimed: boolean;
};

/** Whether you've found the shiba on this browser. */
export type ShibaReward = {
    isClaimed: boolean;
};

/**
 * Rounds of darts from the throwing line that each score more than
 * `scoreToBeat`, `roundsInARow` of them in a row; `isClaimed` once done.
 */
export type DartsReward = {
    scoreToBeat: number;
    roundsInARow: number;
    isClaimed: boolean;
};

/** The fastest runs, on this browser or everyone's, fastest first. */
export type ElfHatLeaderboard = Array<{
    durationMs: number;
    /** When it was run, as an ISO timestamp. */
    at: string;
    /** Who ran it: missing on times set before players entered a name. */
    name?: string;
    /** The run's id on the shared leaderboard; none on this browser's. */
    id?: string;
}>;
