// PROGRESSION_LOGIC §2.2b: source activity type → sport. Anything unmapped is excluded.
import type { Sport, OtherKind } from "../engine/types";

export type Mapped = { sport: Sport } | { sport: "other"; otherKind: OtherKind };

const GARMIN: Record<string, Mapped> = {
  running: { sport: "running" }, treadmill_running: { sport: "running" }, trail_running: { sport: "running" },
  soccer: { sport: "football" },
  tennis: { sport: "tennis" }, tennis_v2: { sport: "tennis" },
  bouldering: { sport: "bouldering" }, indoor_climbing: { sport: "bouldering" },
  strength_training: { sport: "gym" },
  cycling: { sport: "other", otherKind: "endurance" }, e_bike_fitness: { sport: "other", otherKind: "endurance" },
  hiking: { sport: "other", otherKind: "endurance" },
  basketball: { sport: "other", otherKind: "court" }, paddelball: { sport: "other", otherKind: "court" },
  jump_rope: { sport: "other", otherKind: "court" },
  // Hyrox-style work (circuits, stations, erg): Other (endurance) load; matched to the Hyrox plan as "hyrox".
  hiit: { sport: "other", otherKind: "endurance" }, indoor_cardio: { sport: "other", otherKind: "endurance" },
  hyrox: { sport: "other", otherKind: "endurance" }, indoor_rowing: { sport: "other", otherKind: "endurance" },
};

const FITBIT: Record<string, Mapped> = {
  RUNNING: { sport: "running" },
  SOCCER: { sport: "football" },
  TENNIS: { sport: "tennis" },
  INDOOR_CLIMBING: { sport: "bouldering" }, CLIMBING: { sport: "bouldering" }, BOULDERING: { sport: "bouldering" },
  WEIGHTLIFTING: { sport: "gym" }, STRENGTH_TRAINING: { sport: "gym" },
  BIKING: { sport: "other", otherKind: "endurance" }, ELECTRIC_BIKE: { sport: "other", otherKind: "endurance" },
  HIKING: { sport: "other", otherKind: "endurance" }, SWIMMING: { sport: "other", otherKind: "endurance" },
  RACKET_SPORTS: { sport: "other", otherKind: "court" }, VOLLEYBALL_BEACH: { sport: "other", otherKind: "court" },
  HIGH_INTENSITY_INTERVAL_TRAINING: { sport: "other", otherKind: "endurance" }, HIIT: { sport: "other", otherKind: "endurance" },
  INTERVAL_TRAINING: { sport: "other", otherKind: "endurance" }, CIRCUIT_TRAINING: { sport: "other", otherKind: "endurance" },
  CROSSFIT: { sport: "other", otherKind: "endurance" }, BOOTCAMP: { sport: "other", otherKind: "endurance" },
  ROWING_MACHINE: { sport: "other", otherKind: "endurance" }, WORKOUT: { sport: "other", otherKind: "endurance" },
};

// Whoop sport_name, normalised: lower case, anything not a letter or digit → "_".
const WHOOP: Record<string, Mapped> = {
  running: { sport: "running" }, treadmill: { sport: "running" }, track_running: { sport: "running" }, trail_running: { sport: "running" },
  soccer: { sport: "football" }, football: { sport: "football" },
  tennis: { sport: "tennis" },
  rock_climbing: { sport: "bouldering" }, climbing: { sport: "bouldering" }, bouldering: { sport: "bouldering" }, climber: { sport: "bouldering" },
  weightlifting: { sport: "gym" }, powerlifting: { sport: "gym" }, strength_trainer: { sport: "gym" }, functional_fitness: { sport: "gym" },
  hiit: { sport: "other", otherKind: "endurance" }, hyrox: { sport: "other", otherKind: "endurance" }, crossfit: { sport: "other", otherKind: "endurance" },
  f45_training: { sport: "other", otherKind: "endurance" }, rowing: { sport: "other", otherKind: "endurance" }, spin: { sport: "other", otherKind: "endurance" },
  cycling: { sport: "other", otherKind: "endurance" }, mountain_biking: { sport: "other", otherKind: "endurance" }, hiking: { sport: "other", otherKind: "endurance" },
  hiking_rucking: { sport: "other", otherKind: "endurance" }, swimming: { sport: "other", otherKind: "endurance" }, stairmaster: { sport: "other", otherKind: "endurance" },
  volleyball: { sport: "other", otherKind: "court" },
  padel: { sport: "other", otherKind: "court" }, basketball: { sport: "other", otherKind: "court" }, squash: { sport: "other", otherKind: "court" }, jumping_rope: { sport: "other", otherKind: "court" },
};
export const whoopType = (name: string) => (name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
export const mapWhoop = (name: string): Mapped | undefined => WHOOP[whoopType(name)];

/** Source types that count as Hyrox-style work when matching the Hyrox plan. */
const HYROX_LIKE = new Set(["hiit", "indoor_cardio", "hyrox", "indoor_rowing", "HIGH_INTENSITY_INTERVAL_TRAINING", "HIIT",
  "INTERVAL_TRAINING", "CIRCUIT_TRAINING", "CROSSFIT", "BOOTCAMP", "ROWING_MACHINE", "WORKOUT",
  "whoop:hiit", "whoop:hyrox", "whoop:crossfit", "whoop:f45_training", "whoop:rowing", "whoop:functional_fitness"]);
export const isHyroxLike = (type: string) => HYROX_LIKE.has(type);

export const mapGarmin = (typeKey: string): Mapped | undefined => GARMIN[typeKey];
export const mapFitbit = (type: string): Mapped | undefined => FITBIT[type];

/** §2.5: drop sessions shorter than 10 minutes. */
export const MIN_SESSION_MIN = 10;
