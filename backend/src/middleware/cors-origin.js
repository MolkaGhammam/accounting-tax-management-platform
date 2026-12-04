export function createCorsOriginValidator(allowedOrigins) {
  return (origin, callback) => {
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    const error = new Error("Origin not allowed by CORS.");
    error.status = 403;
    error.code = "CORS_ORIGIN_DENIED";
    return callback(error);
  };
}
