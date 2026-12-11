import { execFile } from "node:child_process";
import { glob, mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Report } from "./report.ts";

const execute = promisify(execFile);

type RunTestsInput = { project: "e2e" | "load"; report: Report; signal: AbortSignal; env?: Record<string, string> };

const decodeXml = (text: string) => {
  const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const decoded = text.replace(/&(amp|lt|gt|quot|apos);/g, (_match, name: string) => entities[name]);
  return decoded;
};

const readResults = ({ xml, diagnostics }: { xml: string; diagnostics: string }): Report["tests"] => {
  const tests: Report["tests"] = [];

  for (const match of xml.matchAll(/<testcase\b([^>]*?)(?:\s*\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attributes = Object.fromEntries(
      [...match[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((attribute) => [attribute[1], decodeXml(attribute[2])]),
    );

    const content = match[2] ?? "";
    const failed = /<(failure|error)\b/.test(content);
    let state = failed ? "failed" : "passed";

    if (/<skipped\b/.test(content)) state = "skipped";

    const name = [attributes.classname, attributes.name].filter(Boolean).join(" > ");
    const errors = failed ? [decodeXml(content), diagnostics] : [];

    tests.push({ name, state, errors });
  }

  return tests;
};

export const runTests = async ({ project, report, signal, env }: RunTestsInput) => {
  signal.throwIfAborted();

  const cwd = fileURLToPath(new URL("../../", import.meta.url));
  const files = await Array.fromAsync(glob(`src/**/*.${project}.test.ts`, { cwd }));
  const directory = fileURLToPath(new URL(`../../../../.report/profile/${report.target}/`, import.meta.url));

  await mkdir(directory, { recursive: true });

  const output = join(directory, `${project}.xml`);

  await rm(output, { force: true });

  let diagnostics = "";
  let failed = false;

  const configuration = project === "load" ? (await import("../load/config.ts")).loadTestConfig : { headless: true };

  report.workload = { project, files, configuration };

  try {
    await execute(
      process.execPath,
      [
        "test",
        "--isolate",
        "--timeout",
        "30000",
        "--reporter",
        "junit",
        "--reporter-outfile",
        output,
        ...files.sort().map((file) => `./${file}`),
      ],
      { cwd, signal, env: { ...process.env, ...env }, maxBuffer: 8 * 1024 * 1024 },
    );
  } catch (error) {
    const failure = error as Error & { stderr?: string };

    failed = true;
    diagnostics = failure.stderr ?? failure.message;
  }

  try {
    const xml = await readFile(output, "utf8");

    report.tests.push(...readResults({ xml, diagnostics }));
  } catch (error) {
    report.errors.push(`Read ${project} results: ${String(error)}`);
  }

  if (!report.tests.length) report.errors.push(`No ${project} tests executed. ${diagnostics}`);

  if (failed || report.tests.some((test) => test.state === "failed")) report.errors.push(`${project} tests failed.`);

  signal.throwIfAborted();
};

export const interruption = () => {
  const controller = new AbortController();
  const abort = () => controller.abort(new Error("Profile interrupted."));

  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);

  const dispose = () => {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
  };

  return { signal: controller.signal, dispose };
};
