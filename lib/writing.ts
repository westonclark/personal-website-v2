import fs from "fs";
import path from "path";
import matter from "gray-matter";
import { marked } from "marked";
import { markedHighlight } from "marked-highlight";
import hljs from "highlight.js";
import cpp from "highlight.js/lib/languages/cpp";

// highlight.js doesn't know Apple framework names, so teach the C/C++ grammar
// Core Audio / Core Foundation naming conventions.
const CORE_AUDIO_RULES = [
  // AudioObjectGetPropertyData(...), CFStringGetCString(...)
  { scope: "title.function", match: /\b(?:Audio|CF)[A-Z]\w*(?=\s*\()/ },
  // AudioObjectPropertyAddress, AudioBufferList, OSStatus, UInt32, CFStringRef
  {
    scope: "type",
    match:
      /\b(?:Audio[A-Z]\w*|OSStatus|[SU]Int(?:8|16|32|64)|Float(?:32|64)|CF[A-Z]\w*Ref)\b/,
  },
  // kAudioObjectPropertyScopeInput, kAudioHardwarePropertyDevices
  { scope: "variable.constant", match: /\bk[A-Z]\w*\b/ },
  // .mSelector, ->mNumberBuffers
  { scope: "property", match: /(?<=\.|->)m[A-Z]\w*\b/ },
];

const SKIP_SCOPES = new Set(["comment", "string", "meta", "number"]);

// The rules have to be added to every nested mode, not just the top level,
// or they won't fire inside struct initializers, function args, etc.
function injectRules(mode: any, seen = new Set<any>()) {
  if (!mode || typeof mode !== "object" || seen.has(mode)) return;
  seen.add(mode);
  if (SKIP_SCOPES.has(mode.scope || mode.className)) return;
  (mode.variants || []).forEach((v: any) => injectRules(v, seen));
  if (Array.isArray(mode.contains)) {
    mode.contains.forEach((m: any) => injectRules(m, seen));
    mode.contains = [...CORE_AUDIO_RULES, ...mode.contains];
  }
}

const coreAudioCpp = (h: typeof hljs) => {
  const grammar = cpp(h);
  injectRules(grammar);
  return grammar;
};

hljs.registerLanguage("cpp", coreAudioCpp); // also covers ```c++
hljs.registerLanguage("c", coreAudioCpp);

marked.use(
  markedHighlight({
    langPrefix: "hljs language-",
    highlight(code, lang) {
      const language = hljs.getLanguage(lang) ? lang : "plaintext";
      return hljs.highlight(code, { language }).value;
    },
  })
);

const postsDir = path.join(process.cwd(), "content/writing");

export type PostMeta = {
  slug: string;
  title: string;
  date: string;
  description: string;
  series?: string;
  part?: number;
};

export type Post = PostMeta & {
  content: string;
};

export function getAllPosts(): PostMeta[] {
  const files = fs.readdirSync(postsDir).filter((f) => f.endsWith(".md"));

  return files
    .map((filename) => {
      const slug = filename.replace(/\.md$/, "");
      const raw = fs.readFileSync(path.join(postsDir, filename), "utf-8");
      const { data } = matter(raw);

      return {
        slug,
        title: data.title ?? slug,
        date: data.date ?? "",
        description: data.description ?? "",
        series: data.series,
        part: data.part,
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function getPost(slug: string): Post | null {
  const filePath = path.join(postsDir, `${slug}.md`);
  if (!fs.existsSync(filePath)) return null;

  const raw = fs.readFileSync(filePath, "utf-8");
  const { data, content } = matter(raw);

  return {
    slug,
    title: data.title ?? slug,
    date: data.date ?? "",
    description: data.description ?? "",
    series: data.series,
    part: data.part,
    content: marked(content) as string,
  };
}
