import { globSync, readFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { posix as path } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const extensions = ['.ts', '.tsx', '.js', '.mjs', '.astro'];
const moduleName = (file: string) => /^src\/modules\/([^/]+)\//.exec(file)?.[1];
const serverOnly = (file: string) =>
  /\.server\.[^.]+$|^src\/(infrastructure|actions)\/|^src\/modules\/[^/]+\/server[./]/.test(
    file,
  );

function checkImports(sources: Record<string, string>) {
  const imports = new Map<string, string[]>();
  const browserEntries: string[] = [];
  const issues = new Set<string>();

  function readImports(file: string, code: string) {
    return ts
      .preProcessFile(code, true, true)
      .importedFiles.flatMap(({ fileName }) => {
        if (!fileName.startsWith('.')) return [fileName];
        if (fileName.endsWith('.css')) return [];

        const base = path.join(path.dirname(file), fileName);
        const candidates = [
          base,
          ...extensions.map((extension) => base + extension),
          ...extensions.map((extension) =>
            path.join(base, 'index' + extension),
          ),
        ];
        const target = candidates.find((candidate) =>
          Object.hasOwn(sources, candidate),
        );
        if (!target) {
          issues.add(`Unresolved import in ${file}: ${fileName}`);
          return [];
        }
        const owner = moduleName(target);
        if (
          owner &&
          owner !== moduleName(file) &&
          target !== `src/modules/${owner}/server.ts` &&
          target !== `src/modules/${owner}/shared.ts`
        ) {
          issues.add(`Private module import: ${file} -> ${target}`);
        }
        return [target];
      });
  }

  for (const [file, source] of Object.entries(sources)) {
    if (file.endsWith('.astro')) {
      const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source)?.[1] ?? '';
      imports.set(file, readImports(file, frontmatter));
      for (const script of source.matchAll(
        /<script\b[^>]*>([\s\S]*?)<\/script>/g,
      )) {
        const entry = `${file}#script-${script.index}`;
        imports.set(entry, readImports(file, script[1]));
        browserEntries.push(entry);
      }
    } else {
      imports.set(file, readImports(file, source));
      if (
        (file.endsWith('.tsx') && !serverOnly(file)) ||
        /^src\/modules\/[^/]+\/shared\.ts$/.test(file)
      ) {
        browserEntries.push(file);
      }
    }
  }

  const checked = new Set<string>();
  const active = new Set<string>();
  function checkCycles(file: string) {
    if (active.has(file))
      issues.add(`Import cycle: ${[...active, file].join(' -> ')}`);
    if (checked.has(file)) return;
    checked.add(file);
    active.add(file);
    for (const dependency of imports.get(file) ?? []) checkCycles(dependency);
    active.delete(file);
  }
  for (const file of imports.keys()) checkCycles(file);

  const browserChecked = new Set<string>();
  function checkBrowserImports(file: string) {
    if (browserChecked.has(file)) return;
    browserChecked.add(file);
    for (const dependency of imports.get(file) ?? []) {
      if (
        serverOnly(dependency) ||
        dependency === 'astro:env/server' ||
        isBuiltin(dependency)
      ) {
        issues.add(`Server-only browser import: ${file} -> ${dependency}`);
      } else {
        checkBrowserImports(dependency);
      }
    }
  }
  browserEntries.forEach(checkBrowserImports);
  return [...issues];
}

describe('source import boundaries', () => {
  it('passes for the current application', () => {
    const files = globSync('src/**/*.{ts,tsx,js,mjs,astro}');
    expect(files.length).toBeGreaterThan(0);
    const sources = Object.fromEntries(
      files.map((file) => [
        file.replaceAll('\\', '/'),
        readFileSync(file, 'utf8'),
      ]),
    );
    expect(checkImports(sources)).toEqual([]);
  });

  it('allows Astro frontmatter to call a public server entry', () => {
    expect(
      checkImports({
        'src/pages/admin.astro':
          "---\nimport '../modules/catalogue/server';\n---",
        'src/modules/catalogue/server.ts': "import './queries';",
        'src/modules/catalogue/queries.ts': '',
      }),
    ).toEqual([]);
  });

  it.each([
    ['src/pages/shop.astro', "<script>import '../features/preview';</script>"],
    ['src/features/Preview.tsx', "import './preview';"],
  ])('rejects a transitive server import from %s', (file, source) => {
    expect(
      checkImports({
        [file]: source,
        'src/features/preview.ts': "import '../modules/catalogue/server';",
        'src/modules/catalogue/server.ts': '',
      }),
    ).toEqual([
      'Server-only browser import: src/features/preview.ts -> src/modules/catalogue/server.ts',
    ]);
  });

  it('rejects imports of another module’s private files and detects cycles', () => {
    expect(
      checkImports({
        'src/modules/catalogue/server.ts': "import '../basket/queries';",
        'src/modules/basket/queries.ts': "import '../catalogue/server';",
      }),
    ).toEqual([
      'Private module import: src/modules/catalogue/server.ts -> src/modules/basket/queries.ts',
      'Import cycle: src/modules/catalogue/server.ts -> src/modules/basket/queries.ts -> src/modules/catalogue/server.ts',
    ]);
  });
});
