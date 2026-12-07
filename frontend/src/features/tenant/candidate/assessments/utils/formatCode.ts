function normalizeNewlines(code: string): string {
  return code.replace(/\r\n?/g, "\n");
}

function collapseBlankLines(lines: string[], maxConsecutive: number): string[] {
  const result: string[] = [];
  let blankCount = 0;
  for (const line of lines) {
    if (line.trim() === "") {
      blankCount += 1;
      if (blankCount <= maxConsecutive) {
        result.push("");
      }
    } else {
      blankCount = 0;
      result.push(line);
    }
  }
  while (result.length > 0 && result[0].trim() === "") result.shift();
  while (result.length > 0 && result[result.length - 1].trim() === "") result.pop();
  return result;
}

/**
 * Strip string literals and comments from a line to count structural braces accurately.
 */
function stripStringsAndComments(line: string, inBlockComment: boolean): { cleaned: string; inBlockComment: boolean } {
  let cleaned = "";
  let i = 0;
  let quote: string | null = null;
  let blockComment = inBlockComment;

  while (i < line.length) {
    const ch = line[i];
    const next = line[i + 1];

    if (blockComment) {
      if (ch === "*" && next === "/") {
        blockComment = false;
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (quote) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      i += 1;
      continue;
    }

    if (ch === "/" && next === "/") {
      break;
    }
    if (ch === "/" && next === "*") {
      blockComment = true;
      i += 2;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      i += 1;
      continue;
    }

    cleaned += ch;
    i += 1;
  }

  return { cleaned, inBlockComment: blockComment };
}

function formatBraceLanguage(code: string, indentSize: number): string {
  const indentUnit = " ".repeat(indentSize);
  const rawLines = normalizeNewlines(code).split("\n");
  const formatted: string[] = [];
  let depth = 0;
  let inBlockComment = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      formatted.push("");
      continue;
    }

    const { cleaned, inBlockComment: nextBlockComment } = stripStringsAndComments(trimmed, inBlockComment);

    // Count leading closing braces on this line (e.g. `}`, `} else {`, `});`)
    let leadingCloses = 0;
    for (const ch of cleaned) {
      if (ch === "}") leadingCloses += 1;
      else if (ch !== " " && ch !== "\t") break;
    }

    const isCaseLabel = /^(case\b.*:|default\s*:)/.test(cleaned);
    const lineDepth = Math.max(0, depth - leadingCloses - (isCaseLabel ? 1 : 0));

    // Align continuation `*` inside block comments neatly by 1 space
    const blockCommentPad = inBlockComment && trimmed.startsWith("*") ? " " : "";
    formatted.push(`${indentUnit.repeat(lineDepth)}${blockCommentPad}${trimmed}`);

    let opens = 0;
    let closes = 0;
    for (const ch of cleaned) {
      if (ch === "{") opens += 1;
      else if (ch === "}") closes += 1;
    }

    depth = Math.max(0, depth + opens - closes);
    inBlockComment = nextBlockComment;
  }

  const compacted = collapseBlankLines(formatted, 1);
  return compacted.length > 0 ? `${compacted.join("\n")}\n` : "";
}

function formatPython(code: string): string {
  const rawLines = normalizeNewlines(code)
    .split("\n")
    .map((line) => line.replace(/\t/g, "    ").replace(/[ \t]+$/g, ""));
  const compacted = collapseBlankLines(rawLines, 2);
  return compacted.length > 0 ? `${compacted.join("\n")}\n` : "";
}

const SQL_CLAUSE_BREAKS =
  /\b(SELECT|FROM|WHERE|LEFT\s+JOIN|RIGHT\s+JOIN|INNER\s+JOIN|OUTER\s+JOIN|FULL\s+JOIN|CROSS\s+JOIN|JOIN|GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET|UNION\s+ALL|UNION|INSERT\s+INTO|VALUES|UPDATE|SET|DELETE\s+FROM)\b/gi;

const SQL_KEYWORDS =
  /\b(select|from|where|and|or|not|in|is|null|as|on|join|left|right|inner|outer|full|cross|group|by|order|asc|desc|having|limit|offset|distinct|union|all|insert|into|values|update|set|delete|create|table|case|when|then|else|end|count|sum|avg|min|max)\b/gi;

function formatSql(code: string): string {
  // Split around single-quoted strings so string contents are never altered
  const segments = normalizeNewlines(code).split(/('(?:''|[^'])*')/g);
  const uppercased = segments
    .map((segment, index) => (index % 2 === 1 ? segment : segment.replace(SQL_KEYWORDS, (kw) => kw.toUpperCase())))
    .join("");

  const collapsed = uppercased
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(SQL_CLAUSE_BREAKS, (match) => `\n${match.replace(/\s+/g, " ").toUpperCase()}`)
    .trim();

  const lines = collapseBlankLines(
    collapsed.split("\n").map((line) => line.trim()),
    1,
  );
  return lines.length > 0 ? `${lines.join("\n")}\n` : "";
}

export function formatCandidateCode(code: string, language: string): string {
  if (!code.trim()) return code;
  const lang = language.toLowerCase();
  if (lang === "python") return formatPython(code);
  if (lang === "sql") return formatSql(code);
  if (lang === "javascript" || lang === "typescript") return formatBraceLanguage(code, 2);
  return formatBraceLanguage(code, 4);
}
