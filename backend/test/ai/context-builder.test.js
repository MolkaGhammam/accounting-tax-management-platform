import test from "node:test";
import assert from "node:assert/strict";
import { buildWorkContext } from "../../src/ai/context/context-builder.js";

const id = (value) => ({ toString: () => value });

test("builds bounded company calculation context without binary data", async () => {
  const context = await buildWorkContext(
    {
      userId: "user-1",
      intent: "calculation",
      quickFacts: "salary=2000",
      history: Array.from({ length: 10 }, (_, index) => ({ role: "user", body: `m${index}` })),
      workspace: {
        _id: id("workspace-1"),
        name: "ACME",
        kind: "company",
        status: "active",
        sector: "services",
      },
    },
    {
      loaders: {
        loadEmployees: async () => [
          { _id: id("employee-1"), first_name: "Ali", last_name: "Ben", base_salary: 2000 },
        ],
        loadFolders: async () => [{ _id: id("folder-1"), name: "Paie" }],
        loadDocuments: async () => [
          {
            _id: id("document-1"),
            title: "Contrat",
            folder_id: id("folder-1"),
            file_data: Buffer.from("secret"),
          },
        ],
      },
    },
  );

  assert.equal(context.employees.length, 1);
  assert.equal(context.history.length, 8);
  assert.equal(context.documents[0].folderName, "Paie");
  assert.equal("file_data" in context.documents[0], false);
});

test("does not load employees for an individual workspace", async () => {
  let employeeLoaderCalled = false;
  const context = await buildWorkContext(
    {
      userId: "user-1",
      intent: "case_analysis",
      workspace: { _id: id("workspace-1"), name: "Client", kind: "individual" },
    },
    {
      loaders: {
        loadEmployees: async () => {
          employeeLoaderCalled = true;
          return [];
        },
        loadFolders: async () => [],
        loadDocuments: async () => [],
      },
    },
  );

  assert.equal(employeeLoaderCalled, false);
  assert.deepEqual(context.employees, []);
});

test("records truncation metadata when a context limit is reached", async () => {
  const context = await buildWorkContext(
    {
      userId: "user-1",
      intent: "calculation",
      workspace: { _id: id("workspace-1"), name: "ACME", kind: "company" },
    },
    {
      loaders: {
        loadEmployees: async ({ limit }) =>
          Array.from({ length: limit }, (_, index) => ({
            _id: id(`employee-${index}`),
            first_name: "User",
            last_name: String(index),
          })),
        loadFolders: async () => [],
        loadDocuments: async () => [],
      },
    },
  );
  assert.ok(context.warnings.includes("workspace_employees_truncated"));
});
