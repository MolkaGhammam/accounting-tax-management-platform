export class ToolRegistry {
  #tools = new Map();

  register(tool) {
    if (!tool?.name || typeof tool.execute !== "function") {
      throw new TypeError("A tool requires a name and execute function.");
    }
    if (this.#tools.has(tool.name)) throw new Error(`Tool already registered: ${tool.name}`);
    this.#tools.set(tool.name, Object.freeze(tool));
    return this;
  }

  has(name) {
    return this.#tools.has(name);
  }

  list() {
    return [...this.#tools.values()].map(({ name, description }) => ({ name, description }));
  }

  async execute(name, input, context = {}) {
    const tool = this.#tools.get(name);
    if (!tool) {
      return {
        tool: name,
        success: false,
        data: null,
        missingInputs: [],
        error: { code: "TOOL_NOT_REGISTERED", message: "The requested tool is not registered." },
      };
    }

    try {
      return await tool.execute(input, context);
    } catch (error) {
      return {
        tool: name,
        success: false,
        data: null,
        missingInputs: [],
        error: {
          code: error?.code || "TOOL_EXECUTION_FAILED",
          message: error?.message || "Tool execution failed.",
        },
      };
    }
  }
}
