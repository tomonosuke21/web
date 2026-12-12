let inputLines = [];

function formatArg(arg) {
  if (arg === null) return "null";
  if (arg === undefined) return "undefined";
  if (typeof arg === "string") return arg;
  if (typeof arg === "object") {
    try {
      return JSON.stringify(arg);
    } catch (_) {
      return String(arg);
    }
  }
  return String(arg);
}

const customConsole = {
  log: (...args) => postMessage({ type: "stdout", text: args.map(formatArg).join(" ") }),
  info: (...args) => postMessage({ type: "stdout", text: args.map(formatArg).join(" ") }),
  warn: (...args) => postMessage({ type: "stdout", text: args.map(formatArg).join(" ") }),
  error: (...args) => postMessage({ type: "error", text: args.map(formatArg).join(" ") }),
};

function readLine() {
  return inputLines.length > 0 ? inputLines.shift() : "";
}

function readAll() {
  const rest = inputLines.join("\n");
  inputLines = [];
  return rest;
}

const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

onmessage = async (event) => {
  const message = event.data;

  if (message.type === "run") {
    inputLines = message.input ? String(message.input).split(/\r?\n/) : [];
    try {
      const fn = new AsyncFunction("console", "readline", "prompt", "input", "readAll", message.code);
      await fn(customConsole, readLine, readLine, readLine, readAll);
    } catch (error) {
      postMessage({ type: "error", text: error && error.message ? error.message : String(error) });
    }
    postMessage({ type: "done" });
  }
};

postMessage({ type: "ready" });
