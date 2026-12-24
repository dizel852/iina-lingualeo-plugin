export const endpoints = {
  login: "https://lingualeo.com/api/auth",
  lookup: "https://api.lingualeo.com/gettranslates",
  save: "https://api.lingualeo.com/SetWords",
} as const;

export interface ApiRequest {
  readonly url: (typeof endpoints)[keyof typeof endpoints];
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface ApiResponse {
  readonly status: number;
  readonly text: string;
  readonly date?: string;
}

export type Transport = (request: ApiRequest) => Promise<ApiResponse>;

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status?: number,
  ) {
    super(code);
  }
}
