/** Shape of every error response returned by the API. */
export type ApiError = {
  code: "VALIDATION_ERROR" | "UNAUTHORIZED" | "CONFLICT" | "NOT_FOUND" | "INTERNAL";
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
};
