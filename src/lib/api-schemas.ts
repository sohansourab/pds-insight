import { z } from "zod";
import {
  categorySchema,
  measureSchema,
  windowTypeSchema,
} from "@/lib/types";

export const apiObservationSchema = z.object({
  id: z.string().min(1),
  stateLabel: z.string().min(1),
  normalizedStateKey: z.string().min(1),
  stateCode: z.string().nullable(),
  scheme: z.string().min(1),
  beneficiaryCategory: categorySchema,
  measure: measureSchema,
  originalQuantity: z.string().nullable(),
  originalUnit: z.string().min(1),
  normalizedQuantity: z.string().nullable(),
  normalizedUnit: z.string().nullable(),
  reportingPeriodLabel: z.string().min(1),
  windowType: windowTypeSchema,
  reportingPeriodStatus: z.enum(["conflicting", "confirmed", "unknown"]),
  measureDefinitionStatus: z.enum(["source-defined", "unresolved"]),
  sourceEdition: z.string().min(1),
  sourceUrl: z.url(),
  printedPage: z.number().int().positive(),
  pdfPage: z.number().int().positive(),
  sourceRowNumber: z.string().min(1),
  validationStatus: z.enum(["validated", "provisional", "quarantined"]),
  materialIssueCount: z.number().int().nonnegative(),
});

const printedMeasureValuesSchema = z.object({
  allocation: z.object({
    aay: z.string().nullable(),
    phh: z.string().nullable(),
    tideOver: z.string().nullable(),
    total: z.string().nullable(),
  }),
  offtake: z.object({
    aay: z.string().nullable(),
    phh: z.string().nullable(),
    tideOver: z.string().nullable(),
    total: z.string().nullable(),
  }),
  distribution: z.object({
    aay: z.string().nullable(),
    phh: z.string().nullable(),
    total: z.string().nullable(),
  }),
});

export const observationPageSchema = z.object({
  mode: z.literal("postgres"),
  total: z.number().int().nonnegative(),
  count: z.number().int().nonnegative(),
  limit: z.number().int().positive(),
  offset: z.number().int().nonnegative(),
  edition: z.string().nullable(),
  windowType: windowTypeSchema.nullable(),
  observations: z.array(apiObservationSchema),
  printedTotal: z.object({
    stateLabel: z.literal("Total"),
    sourceRowNumber: z.null(),
    printedPage: z.number().int().positive(),
    pdfPage: z.number().int().positive(),
    unit: z.string().min(1),
    values: printedMeasureValuesSchema,
  }).nullable(),
});

export const summaryApiSchema = z.object({
  mode: z.literal("postgres"),
  editionCount: z.number().int().nonnegative(),
  editions: z.array(z.string()),
  states: z.number().int().nonnegative(),
  observationCountsByStatus: z.object({
    validated: z.number().int().nonnegative(),
    provisional: z.number().int().nonnegative(),
    quarantined: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
  lastIngestion: z.string().datetime().nullable(),
});

export const periodsApiSchema = z.object({
  mode: z.literal("postgres"),
  count: z.number().int().nonnegative(),
  periods: z.array(z.object({
    edition: z.string().min(1),
    sha256Prefix: z.string().regex(/^[0-9a-f]{12}$/),
    sourceUrl: z.url(),
    retrievedAt: z.string().datetime(),
    windows: z.array(z.object({
      type: windowTypeSchema,
      printedPage: z.number().int().positive(),
      pdfPage: z.number().int().positive(),
      observationCount: z.number().int().nonnegative(),
    })).length(2),
  })),
});

export const severityClassSchema = z.enum(["rounding", "material", "informational", "missing"]);
export const issueCategorySchema = z.enum(["within_edition", "cross_edition", "missing"]);

const issueDetailSchema = z.object({
  edition: z.string().min(1),
  issueCode: z.enum([
    "aggregate_total_mismatch",
    "row_component_total_mismatch",
    "cumulative_monthly_delta_mismatch",
  ]),
  category: z.literal("within_edition").or(z.literal("cross_edition")),
  severityClass: severityClassSchema,
  windowType: windowTypeSchema,
  stateLabel: z.string().min(1),
  sourceRowNumber: z.string().nullable(),
  measure: measureSchema,
  beneficiaryCategory: categorySchema.nullable(),
  column: z.string().min(1),
  printedValue: z.string().nullable(),
  computedValue: z.string().nullable(),
  difference: z.string().min(1),
  unit: z.string().min(1),
});

export const qualityApiSchema = z.object({
  mode: z.literal("postgres"),
  editions: z.array(z.object({
    edition: z.string().min(1),
    issueCount: z.number().int().nonnegative(),
    counts: z.array(z.object({
      type: z.string().min(1),
      category: issueCategorySchema,
      severity: severityClassSchema,
      count: z.number().int().nonnegative(),
    })),
  })),
  distributionFlag: z.object({
    active: z.boolean(),
    message: z.string().nullable(),
    matches: z.number().int().nonnegative(),
    mismatches: z.number().int().nonnegative(),
    notComparable: z.number().int().nonnegative(),
    comparisons: z.number().int().nonnegative(),
  }),
  materialIssues: z.array(issueDetailSchema),
  crossEditionIssues: z.array(issueDetailSchema),
});

export const healthApiSchema = z.object({
  status: z.literal("ready"),
  mode: z.literal("postgres"),
  counts: z.object({
    editions: z.number().int().nonnegative(),
    observations: z.number().int().nonnegative(),
  }),
});

export type ApiObservation = z.infer<typeof apiObservationSchema>;
export type ObservationPage = z.infer<typeof observationPageSchema>;
export type SummaryApi = z.infer<typeof summaryApiSchema>;
export type PeriodsApi = z.infer<typeof periodsApiSchema>;
export type QualityApi = z.infer<typeof qualityApiSchema>;
