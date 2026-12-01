export type ProjectionMethod = "linear" | "average7" | "average30" | "runRate";

export const PROJECTION_METHODS: readonly ProjectionMethod[] = [
  "linear",
  "average7",
  "average30",
  "runRate",
];

/** One AI Gateway log entry, normalized from the Cloudflare API shape. */
export interface GatewayLog {
  id: string;
  createdAt: string;
  provider: string;
  model: string;
  cost: number;
  tokensIn: number;
  tokensOut: number;
  success: boolean;
}

/** Aggregated usage for one UTC day, provider and model. This is what gets stored. */
export interface DailyAggregate {
  date: string; // YYYY-MM-DD (UTC)
  provider: string;
  model: string;
  requests: number;
  errors: number;
  cost: number;
  tokensIn: number;
  tokensOut: number;
}

/** Usage for one UTC day across all providers and models. */
export interface DailyTotal {
  date: string;
  requests: number;
  errors: number;
  cost: number;
  tokensIn: number;
  tokensOut: number;
}

export interface Settings {
  monthlyTarget: number;
  poolAmount: number;
  poolAsOf: string | null; // YYYY-MM-DD on which the pool balance was set
  retentionDays: number; // how long daily aggregates are kept
  projectionMethods: ProjectionMethod[];
}

export const DEFAULT_SETTINGS: Settings = {
  monthlyTarget: 0,
  poolAmount: 0,
  poolAsOf: null,
  retentionDays: 400,
  projectionMethods: ["linear", "average7", "runRate"],
};

export interface Annotation {
  id: string;
  subject: string;
  date: string | null;
  note: string;
  tags: string[];
  followUp: boolean;
  done: boolean;
  createdAt: string;
  updatedAt: string;
}
