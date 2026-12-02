// The two athletes this app serves. Shared by sync/ (Node) and app/ (browser).
// Each person has their own raw/, data/, secrets and output file, so sync can run for both.
//
// Secrets per person (in .env and as GitHub repo secrets):
//   Can: GARMIN_PERSONAL_API_KEY,       secrets/google_token.json
//   Efe: EFE_GARMIN_PERSONAL_API_KEY,   secrets/efe/google_token.json,
//        EFE_HISTORY_KEY (decrypts history/efe-whoop.json, imported once by sync/whoop-import.ts)
// The Google OAuth client (secrets/client_secret.json) is shared. A source with no secret is skipped.

export type PersonId = "can" | "efe";

export interface Device { name: string; model: string; img: string; detail: string }

export interface Person {
  id: PersonId;
  name: string;
  file: string;      // public/<file>, what the app loads
  envPrefix: string; // prefix for .env keys
  secrets: string;   // folder with google_token.json
  raw: string;       // raw API output
  data: string;      // normalised Session[] / Night[]
  devices: Device[];
}

export const PEOPLE: Person[] = [
  {
    id: "can", name: "Can", file: "data.json", envPrefix: "", secrets: "secrets", raw: "raw", data: "data",
    devices: [
      { name: "Garmin", model: "Forerunner", img: "devices/garmin.png", detail: "Running · gym · history" },
      { name: "Fitbit", model: "Air", img: "devices/fitbit.png", detail: "Football · climbing · sleep · HRV" },
    ],
  },
  {
    id: "efe", name: "Efe", file: "data.efe.json", envPrefix: "EFE_", secrets: "secrets/efe", raw: "raw/efe", data: "data/efe",
    devices: [
      { name: "Garmin", model: "", img: "devices/garmin.png", detail: "Activities · gym" },
      { name: "Fitbit", model: "", img: "devices/fitbit.png", detail: "Activities · sleep" },
      { name: "Whoop", model: "History", img: "devices/band.svg", detail: "Past workouts · sleep · HRV" },
    ],
  },
];

export const person = (id: string): Person => PEOPLE.find((p) => p.id === id) ?? PEOPLE[0];
