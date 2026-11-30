import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";
import { compileModule } from "svelte/compiler";

// Load application code with only the platform boundary replaced.
export async function loadModule(path, imports, env = {}) {
  const source = await readFile(new URL(path, import.meta.url), "utf8");
  let { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext },
  });
  if (path.endsWith(".svelte.ts")) {
    outputText = compileModule(outputText, { filename: path, generate: "client" }).js.code;
  }
  const module = new SourceTextModule(outputText, {
    initializeImportMeta: (meta) => { meta.env = env; },
  });
  await module.link(async (name) => {
    const exports = imports[name] ?? (name.startsWith("svelte/") ? await import(name) : undefined);
    if (!exports) throw new Error(`Unexpected import: ${name}`);
    return new SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    });
  });
  await module.evaluate();
  return module.namespace;
}
