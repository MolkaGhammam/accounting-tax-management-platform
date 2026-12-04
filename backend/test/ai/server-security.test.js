import test from "node:test";
import assert from "node:assert/strict";
import { createCorsOriginValidator } from "../../src/middleware/cors-origin.js";

test("allows configured origins and same-origin requests", async () => {
  const validate = createCorsOriginValidator(new Set(["https://app.example.test"]));
  for (const origin of [undefined, "https://app.example.test"]) {
    await new Promise((resolve, reject) => {
      validate(origin, (error, allowed) => {
        try {
          assert.equal(error, null);
          assert.equal(allowed, true);
          resolve();
        } catch (assertionError) {
          reject(assertionError);
        }
      });
    });
  }
});

test("rejects untrusted origins with a controlled 403 error", async () => {
  const validate = createCorsOriginValidator(new Set(["https://app.example.test"]));
  await new Promise((resolve, reject) => {
    validate("https://evil.example", (error) => {
      try {
        assert.equal(error.status, 403);
        assert.equal(error.code, "CORS_ORIGIN_DENIED");
        assert.doesNotMatch(error.message, /evil\.example/);
        resolve();
      } catch (assertionError) {
        reject(assertionError);
      }
    });
  });
});
