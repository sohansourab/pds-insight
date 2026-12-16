import { z } from "zod";

export const measureSchema = z.enum(["allocation", "offtake", "distribution"]);
export const categorySchema = z.enum(["AAY", "PHH", "TIDE_OVER", "TOTAL"]);
export const windowTypeSchema = z.enum(["month", "cumulative"]);
export const quantitySchema = z.string().regex(/^(0|[1-9]\d*)(\.\d{1,3})?$/);

export const observationSchema = z.object({
  id: z.string().min(1),
  stateLabel: z.string().min(1),
  normalizedStateKey: z.string().min(1).optional(),
  stateCode: z.string().nullable(),
  scheme: z.string().min(1),
  beneficiaryCategory: categorySchema,
  measure: measureSchema,
  originalQuantity: quantitySchema.nullable(),
  originalUnit: z.string().min(1),
  normalizedQuantity: quantitySchema.nullable(),
  normalizedUnit: z.string().nullable(),
  reportingPeriodLabel: z.string().min(1),
  windowType: windowTypeSchema.optional(),
  materialIssueCount: z.number().int().nonnegative().optional(),
  reportingPeriodStatus: z.enum(["conflicting", "confirmed", "unknown"]),
  measureDefinitionStatus: z.enum(["source-defined", "unresolved"]),
  revisionStatus: z.enum(["unknown", "provisional", "final", "revised"]),
  sourceEdition: z.string().min(1),
  sourceUrl: z.url(),
  printedPage: z.number().int().positive(),
  pdfPage: z.number().int().positive(),
  sourceRowNumber: z.string().min(1),
  validationStatus: z.enum(["demo-only", "validated", "provisional", "quarantined"]),
}).superRefine((observation, context) => {
  if (
    observation.measure === "distribution"
    && observation.beneficiaryCategory === "TIDE_OVER"
  ) {
    context.addIssue({
      code: "custom",
      message: "The inspected source has no Tide Over Distribution column.",
      path: ["beneficiaryCategory"],
    });
  }
});

export const observationSortFieldSchema = z.enum([
  "state",
  "edition",
  "measure",
  "category",
  "quantity",
]);
export const observationSortOrderSchema = z.enum(["asc", "desc"]);

export const observationFilterSchema = z.object({
  state: z.string().trim().max(80).optional(),
  measure: measureSchema.optional(),
  category: categorySchema.optional(),
  windowType: windowTypeSchema.optional(),
  edition: z.string().trim().min(1).max(120).optional(),
  scheme: z.string().trim().min(1).max(80).optional(),
  sort: observationSortFieldSchema.optional(),
  order: observationSortOrderSchema.default("asc"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});

export type Measure = z.infer<typeof measureSchema>;
export type Category = z.infer<typeof categorySchema>;
export type WindowType = z.infer<typeof windowTypeSchema>;
export type Observation = z.infer<typeof observationSchema>;
export type ObservationFilter = z.infer<typeof observationFilterSchema>;
export type ObservationSortField = z.infer<typeof observationSortFieldSchema>;
export type ObservationSortOrder = z.infer<typeof observationSortOrderSchema>;

export interface SourceTableRow {
  stateLabel: string;
  stateCode: string | null;
  sourceRowNumber: string;
  allocation: {
    aay: string | null;
    phh: string | null;
    tideOver: string | null;
    total: string | null;
  };
  offtake: {
    aay: string | null;
    phh: string | null;
    tideOver: string | null;
    total: string | null;
  };
  distribution: {
    aay: string | null;
    phh: string | null;
    total: string | null;
  };
}
