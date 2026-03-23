type ErrorWithResponse = {
  response?: {
    data?: {
      detail?: string;
      message?: string;
    };
    status?: number;
  };
  message?: string;
};

function fromObject(error: object) {
  const candidate = error as ErrorWithResponse;
  return candidate.response?.data?.detail || candidate.response?.data?.message || candidate.message || null;
}

export function extractErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "string" && error.trim()) {
    return error;
  }

  if (error && typeof error === "object") {
    const message = fromObject(error);
    if (message) {
      return message;
    }
  }

  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return fallback;
}
