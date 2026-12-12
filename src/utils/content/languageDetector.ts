const LANGUAGE_GROUPS: ReadonlyArray<readonly [string, string]> = [
  ["javascript", "js mjs cjs"],
  ["jsx", "jsx"],
  ["typescript", "ts"],
  ["tsx", "tsx"],
  ["markup", "html htm xhtml xml xaml svg vue svelte"],
  ["css", "css"],
  ["scss", "scss"],
  ["sass", "sass"],
  ["less", "less"],
  ["stylus", "styl"],
  ["json", "json json5 jsonc"],
  ["yaml", "yaml yml"],
  ["python", "py pyw"],
  ["java", "java"],
  ["kotlin", "kt kts"],
  ["scala", "scala"],
  ["groovy", "groovy"],
  ["csharp", "cs"],
  ["fsharp", "fs fsx"],
  ["vbnet", "vb"],
  ["c", "c h"],
  ["cpp", "cpp cc cxx hpp hh hxx"],
  ["objectivec", "m mm"],
  ["swift", "swift"],
  ["rust", "rs"],
  ["go", "go"],
  ["ruby", "rb"],
  ["erb", "erb"],
  ["php", "php"],
  ["lua", "lua"],
  ["perl", "pl pm"],
  ["r", "r"],
  ["julia", "jl"],
  ["bash", "sh bash zsh"],
  ["fish", "fish"],
  ["powershell", "ps1"],
  ["batch", "bat cmd"],
  ["sql", "sql"],
  ["prisma", "prisma"],
  ["ini", "ini cfg conf config"],
  ["properties", "properties prop"],
  ["toml", "toml"],
  ["clojure", "clj cljs edn"],
  ["elixir", "ex exs"],
  ["erlang", "erl"],
  ["haskell", "hs"],
  ["elm", "elm"],
  ["markdown", "md markdown"],
  ["mdx", "mdx"],
  ["latex", "tex latex"],
  ["docker", "dockerfile"],
  ["gradle", "gradle"],
  ["cmake", "cmake"],
  ["makefile", "make mk"],
  ["nix", "nix"],
  ["dart", "dart"],
  ["log", "log"],
  ["text", "csv tsv txt text"],
];

const EXTENSION_TO_LANGUAGE = new Map<string, string>();
for (const [lang, exts] of LANGUAGE_GROUPS) {
  for (const ext of exts.split(" ")) {
    EXTENSION_TO_LANGUAGE.set(ext, lang);
  }
}

const SPECIAL_FILES = new Map<string, string>([
  ["dockerfile", "docker"],
  ["makefile", "makefile"],
  ["cmakelists.txt", "cmake"],
  ["rakefile", "ruby"],
  ["gemfile", "ruby"],
  ["procfile", "text"],
  ["readme", "markdown"],
  ["license", "text"],
  ["copying", "text"],
  ["authors", "text"],
  ["todo", "text"],
  ["changelog", "text"],
  [".gitignore", "git"],
  [".gitattributes", "git"],
  [".gitmodules", "git"],
  [".env", "bash"],
  [".env.example", "bash"],
  ["gradlew", "bash"],
]);

export function detectLanguage(filename: string): string | null {
  const basename = filename.slice(filename.lastIndexOf("/") + 1).toLowerCase();
  const special = SPECIAL_FILES.get(basename);
  if (special !== undefined) {
    return special;
  }
  const dot = basename.lastIndexOf(".");
  return dot === -1 ? null : (EXTENSION_TO_LANGUAGE.get(basename.slice(dot + 1)) ?? null);
}
